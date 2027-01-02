package com.atelier.academic;

import android.os.Handler;
import android.os.Looper;
import android.os.SystemClock;
import android.util.Base64;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.nio.charset.StandardCharsets;
import java.security.SecureRandom;
import java.time.Instant;
import java.time.format.DateTimeParseException;
import java.util.Collections;
import java.util.HashMap;
import java.util.HashSet;
import java.util.Iterator;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.concurrent.ArrayBlockingQueue;
import java.util.concurrent.RejectedExecutionException;
import java.util.concurrent.ThreadPoolExecutor;
import java.util.concurrent.TimeUnit;

import okhttp3.Call;
import okhttp3.ConnectionSpec;
import okhttp3.CookieJar;
import okhttp3.MediaType;
import okhttp3.OkHttpClient;
import okhttp3.Request;
import okhttp3.RequestBody;
import okhttp3.Response;
import okhttp3.ResponseBody;
import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

/**
 * Adaptador HTTPS nativo. El WebView nunca recibe el bearer ni el token de
 * reautenticación ni el desafío real de MFA; no usa cookies WebView,
 * Preferences, archivos ni logs.
 */
@CapacitorPlugin(name = "AtelierNative")
public final class AtelierNativePlugin extends Plugin {
    private static final int BODY_LIMIT = 1024 * 1024;
    private static final int RESPONSE_LIMIT = 2 * 1024 * 1024;
    private static final MediaType JSON = MediaType.get("application/json; charset=utf-8");
    private final String origin = ApiPolicy.validatedOrigin(BuildConfig.ATELIER_API_ORIGIN);
    private final Object mutex = new Object();
    private final SecureRandom random = new SecureRandom();
    private String bearer;
    // Sólo un desafío pre-sesión en memoria. El WebView recibe un marcador independiente.
    private PendingMfa pendingMfa;
    private long visibilityEpoch;
    private final Handler expiryHandler = new Handler(Looper.getMainLooper());
    private final Runnable expireChallenge = () -> {
        synchronized (mutex) {
            if (pendingMfa != null && pendingMfa.expired(SystemClock.elapsedRealtime())) clearLocked();
        }
    };
    private final SessionEpoch epochs = new SessionEpoch();
    private final Map<String, Reauth> reauth = new HashMap<>();
    private final ThreadPoolExecutor executor = new ThreadPoolExecutor(
        2, 2, 0, TimeUnit.SECONDS, new ArrayBlockingQueue<>(16), new ThreadPoolExecutor.AbortPolicy());
    private final OkHttpClient http = new OkHttpClient.Builder()
        .cookieJar(CookieJar.NO_COOKIES)
        .followRedirects(false)
        .followSslRedirects(false)
        .retryOnConnectionFailure(false)
        .connectionSpecs(Collections.singletonList(ConnectionSpec.MODERN_TLS))
        .connectTimeout(5, TimeUnit.SECONDS)
        .readTimeout(10, TimeUnit.SECONDS)
        .callTimeout(15, TimeUnit.SECONDS)
        .build();
    // El diagnóstico de solo lectura tolera el arranque en frío; mutaciones no.
    private final OkHttpClient healthHttp = http.newBuilder()
        .readTimeout(55, TimeUnit.SECONDS)
        .callTimeout(60, TimeUnit.SECONDS)
        .build();

    private static final class Reauth {
        final String marker, secret;
        Reauth(String marker, String secret) { this.marker = marker; this.secret = secret; }
    }

    private static final class StaleSessionException extends IOException {
        StaleSessionException() { super("session changed"); }
    }

    private static final class Result {
        final int status;
        final JSONObject body;
        Result(int status, JSONObject body) { this.status = status; this.body = body; }
    }

    private static final Set<String> ERROR_CODES = new HashSet<>(java.util.Arrays.asList(
        "invalid_request", "unauthenticated", "forbidden", "not_found", "conflict",
        "payload_too_large", "validation_error", "rate_limited", "internal_error",
        "unavailable", "session_reset_required", "reauthentication_required", "proof_failed", "password_policy",
        "mfa_required", "mfa_enrollment_required",
        "version_conflict", "quote_changed", "unit_unavailable", "idempotency_conflict",
        "payment_reference_conflict", "invalid_transition"
    ));

    private static JSObject errorBody(String code) {
        JSObject body = new JSObject();
        body.put("code", code);
        return body;
    }

    private static void resolve(PluginCall call, int status, Object body) {
        JSObject result = new JSObject();
        result.put("status", status);
        result.put("body", body == null ? JSONObject.NULL : body);
        call.resolve(result);
    }

    private static void error(PluginCall call, int status, String code) {
        resolve(call, status, errorBody(code));
    }

    private void enqueue(PluginCall call, Runnable work) {
        try { executor.execute(work); }
        catch (RejectedExecutionException ignored) { error(call, 429, "rate_limited"); }
    }

    private void clearPendingLocked() {
        expiryHandler.removeCallbacks(expireChallenge);
        pendingMfa = null;
    }

    private long clearLocked() {
        clearPendingLocked();
        bearer = null;
        reauth.clear();
        return epochs.invalidate();
    }

    private void clearSession() {
        synchronized (mutex) { clearLocked(); }
    }

    @PluginMethod
    public void clear(PluginCall call) {
        clearSession();
        call.resolve();
    }

    private String marker() {
        byte[] bytes = new byte[32];
        random.nextBytes(bytes);
        return Base64.encodeToString(bytes, Base64.URL_SAFE | Base64.NO_WRAP | Base64.NO_PADDING);
    }

    @PluginMethod
    public void login(PluginCall call) {
        String username = call.getString("username");
        String password = call.getString("password");
        if (username == null || !username.matches("^[a-z0-9][a-z0-9._-]{2,63}$")
                || password == null || password.isEmpty() || password.codePointCount(0, password.length()) > 128) {
            error(call, 422, "validation_error");
            return;
        }
        final long attempt;
        synchronized (mutex) { attempt = clearLocked(); }
        if (origin.isEmpty()) { error(call, 0, "unconfigured"); return; }
        final JSObject json = new JSObject();
        json.put("username", username);
        json.put("password", password);
        enqueue(call, () -> {
            try {
                Result response = exchange("POST", ApiPolicy.BASE + "/auth/android/login", json.toString(),
                    null, null, null, attempt);
                synchronized (mutex) {
                    if (epochs.current() != attempt) { error(call, 0, "cancelled"); return; }
                    if (response.status == 202) {
                        JSONObject body = response.body;
                        if (body == null || !Boolean.TRUE.equals(body.opt("mfa_required"))
                                || !(body.opt("challenge") instanceof String)
                                || !ApiPolicy.TOKEN.matcher(body.optString("challenge")).matches()
                                || !validDate(body.optString("expires_at"))
                                || body.has("access_token") || body.has("user_id") || body.has("token") || body.has("reauth_token")) {
                            error(call, 502, "invalid_response");
                            return;
                        }
                        String localMarker = marker();
                        pendingMfa = new PendingMfa(localMarker, body.optString("challenge"), SystemClock.elapsedRealtime());
                        expiryHandler.postDelayed(expireChallenge, PendingMfa.MAX_AGE_MS);
                        JSObject safe = new JSObject();
                        safe.put("mfa_required", true);
                        safe.put("challenge", localMarker);
                        safe.put("expires_at", body.optString("expires_at"));
                        resolve(call, 202, safe);
                    } else finishLoginLocked(call, response);
                }
            } catch (StaleSessionException ignored) {
                error(call, 0, "cancelled");
            } catch (IOException | JSONException | RuntimeException ignored) {
                error(call, 0, "unavailable");
            }
        });
    }

    private static boolean validDate(String value) {
        if (value.length() > 40 || !value.endsWith("Z")) return false;
        try { Instant.parse(value); return true; }
        catch (DateTimeParseException ignored) { return false; }
    }

    /** Called only while holding mutex and after verifying the expected session epoch. */
    private void finishLoginLocked(PluginCall call, Result response) {
        if (response.status != 200) {
            // exchange() has already reduced non-success bodies to safeError.
            // Unexpected success never becomes a credential-bearing response.
            if (response.status >= 400) resolve(call, response.status, response.body);
            else error(call, 502, "invalid_response");
            return;
        }
        JSONObject body = response.body;
        if (body == null) { error(call, 502, "invalid_response"); return; }
        String raw = body.optString("access_token", "");
        String userId = body.optString("user_id", ""), role = body.optString("role", "");
        String expiresAt = body.optString("expires_at", "");
        if (!ApiPolicy.TOKEN.matcher(raw).matches() || !ApiPolicy.UUID_PATTERN.matcher(userId).matches()
                || !("empleado".equals(role) || "administrador".equals(role))
                || !(body.opt("must_reset") instanceof Boolean)
                || !validDate(expiresAt)
                || body.optInt("idle_seconds", -1) != 1800
                || body.has("challenge") || Boolean.TRUE.equals(body.opt("mfa_required"))
                || (body.has("mfa_enabled") && !(body.opt("mfa_enabled") instanceof Boolean))
                || (body.has("mfa_enrollment_required") && !(body.opt("mfa_enrollment_required") instanceof Boolean))) {
            error(call, 502, "invalid_response");
            return;
        }
        clearPendingLocked();
        bearer = raw;
        // Explicit identity projection; never expose bearer/real challenge/reauth credential.
        JSObject safe = new JSObject();
        safe.put("user_id", userId);
        safe.put("role", role);
        safe.put("must_reset", body.optBoolean("must_reset"));
        safe.put("expires_at", expiresAt);
        safe.put("idle_seconds", 1800);
        if (body.has("mfa_enabled")) safe.put("mfa_enabled", body.optBoolean("mfa_enabled"));
        if (body.has("mfa_enrollment_required")) safe.put("mfa_enrollment_required", body.optBoolean("mfa_enrollment_required"));
        resolve(call, 200, safe);
    }

    @PluginMethod
    public void verifyMfa(PluginCall call) {
        String localMarker = call.getString("challenge"), code = call.getString("code");
        if (localMarker == null || !ApiPolicy.TOKEN.matcher(localMarker).matches() || code == null
                || !code.matches("^(?:[0-9]{6}|[0-9a-fA-F]{32}|[0-9a-fA-F]{8}(?:-[0-9a-fA-F]{8}){3})$")) {
            error(call, 422, "validation_error");
            return;
        }
        if (origin.isEmpty()) { error(call, 0, "unconfigured"); return; }
        final long attempt;
        final PendingMfa slot;
        synchronized (mutex) {
            long now = SystemClock.elapsedRealtime();
            if (pendingMfa != null && pendingMfa.expired(now)) clearLocked();
            if (pendingMfa == null || !pendingMfa.marker.equals(localMarker)) {
                error(call, 401, "unauthenticated"); return;
            }
            if (!pendingMfa.claim(localMarker, now)) {
                error(call, 429, "rate_limited"); return;
            }
            slot = pendingMfa;
            attempt = epochs.current();
        }
        final JSObject json = new JSObject();
        // Server challenge is never accepted from JavaScript; only the local marker is.
        json.put("challenge", slot.challenge);
        json.put("code", code);
        Runnable verify = () -> {
            try {
                Result response = exchange("POST", ApiPolicy.BASE + "/auth/android/login/verify",
                    json.toString(), null, null, null, attempt);
                synchronized (mutex) {
                    if (epochs.current() != attempt || pendingMfa != slot) {
                        error(call, 0, "cancelled"); return;
                    }
                    if (response.status == 200) clearPendingLocked();
                    else slot.finish();
                    finishLoginLocked(call, response);
                }
            } catch (StaleSessionException ignored) {
                error(call, 0, "cancelled");
            } catch (IOException | JSONException | RuntimeException ignored) {
                synchronized (mutex) {
                    // A lost response might have consumed a challenge/recovery code.
                    // Restart login rather than guessing the remote outcome.
                    if (epochs.current() == attempt && pendingMfa == slot) clearLocked();
                }
                error(call, 0, "network_error");
            }
        };
        try { executor.execute(verify); }
        catch (RejectedExecutionException ignored) {
            synchronized (mutex) {
                if (pendingMfa == slot && epochs.current() == attempt) slot.finish();
            }
            error(call, 429, "rate_limited");
        }
    }

    @PluginMethod
    public void request(PluginCall call) {
        String target = call.getString("path");
        String method = call.getString("method", "GET");
        ApiPolicy.Route route = ApiPolicy.find(method, target);
        if (route == null) { error(call, 400, "invalid_request"); return; }
        String body = call.getString("bodyJson");
        if ("GET".equals(method) && body != null) {
            error(call, 400, "invalid_request"); return;
        }
        if (body != null && body.getBytes(StandardCharsets.UTF_8).length > BODY_LIMIT) {
            error(call, 413, "payload_too_large"); return;
        }
        final JSONObject parsedBody;
        try { parsedBody = body == null ? null : new JSONObject(body); }
        catch (JSONException ignored) { error(call, 422, "validation_error"); return; }

        String idem = null, reauthMarker = null;
        JSObject headers = call.getObject("headers");
        if (headers != null) {
            Iterator<String> keys = headers.keys();
            Set<String> seen = new HashSet<>();
            while (keys.hasNext()) {
                String key = keys.next(), lower = key.toLowerCase(Locale.ROOT);
                Object value = headers.opt(key);
                if (!(value instanceof String) || !seen.add(lower)) { error(call, 400, "invalid_request"); return; }
                if ("idempotency-key".equals(lower)) idem = (String) value;
                else if ("x-reauth-token".equals(lower)) reauthMarker = (String) value;
                else { error(call, 400, "invalid_request"); return; }
            }
        }
        if ((route.idempotent && (idem == null || !ApiPolicy.UUID_PATTERN.matcher(idem).matches()))
                || (!route.idempotent && idem != null)
                || (reauthMarker != null && (!ApiPolicy.TOKEN.matcher(reauthMarker).matches() || route.reauthPurpose == null))) {
            error(call, 400, "invalid_request");
            return;
        }
        if (route.reauthRequired && reauthMarker == null) {
            error(call, 403, "reauthentication_required"); return;
        }

        final boolean logout = "/api/v1/auth/logout".equals(target);
        final boolean reset = "/api/v1/auth/android/reset".equals(target);
        final String secret, reauthSecret;
        final long session, initialVisibility;
        final boolean accountProof = target.startsWith(ApiPolicy.BASE + "/auth/mfa/")
            || target.startsWith(ApiPolicy.BASE + "/auth/telegram/")
            || (ApiPolicy.BASE + "/auth/reauthenticate").equals(target);
        synchronized (mutex) {
            secret = route.publicRoute ? null : bearer;
            if (logout || reset) {
                // Purga aun sin red, credencial remota se usa solo en ESTA petición.
                clearLocked();
            }
            session = epochs.current();
            initialVisibility = visibilityEpoch;
            if (!route.publicRoute && secret == null) { error(call, 401, "unauthenticated"); return; }
            if (reauthMarker != null) {
                Reauth slot = reauth.get(route.reauthPurpose);
                if (slot == null || !slot.marker.equals(reauthMarker)) {
                    error(call, 403, "reauthentication_required"); return;
                }
                reauthSecret = slot.secret;
            } else reauthSecret = null;
        }
        if (origin.isEmpty()) { error(call, 0, "unconfigured"); return; }

        final String key = idem, markerUsed = reauthMarker;
        enqueue(call, () -> {
            try {
                // Logout conserva únicamente su llamada de revocación, aun si
                // empieza una nueva sesión; el resto se invalida antes de red.
                Long expected = logout || (route.publicRoute && !reset) ? null : session;
                synchronized (mutex) {
                    if (accountProof && initialVisibility != visibilityEpoch) {
                        error(call, 0, "cancelled"); return;
                    }
                }
                Result response = exchange(method, target, body, secret, key, reauthSecret, expected);
                synchronized (mutex) {
                    // No entregar datos privados a una sesión nueva o cerrada.
                    if (!logout && (!route.publicRoute || reset) && epochs.current() != session) {
                        // Ya ejecutada: no afirmar cancelación/rollback del efecto remoto.
                        error(call, 0, "network_error"); return;
                    }
                    if (!route.publicRoute && !logout && response.status == 401 && epochs.current() == session) clearLocked();
                    if ("/api/v1/auth/password".equals(target) && response.status == 204 && epochs.current() == session) clearLocked();
                    if (response.status >= 200 && response.status < 300
                            && (target.equals(ApiPolicy.BASE + "/auth/mfa/confirm")
                            || target.equals(ApiPolicy.BASE + "/auth/mfa/disable")
                            || target.equals(ApiPolicy.BASE + "/auth/mfa/recovery-codes"))) reauth.clear();
                    // QR, recovery codes, binding link and step-up are one-time
                    // sensitive outputs. Never cross a native background boundary.
                    if (accountProof && initialVisibility != visibilityEpoch) {
                        error(call, 0, "network_error"); return;
                    }
                    if (markerUsed != null && response.status >= 200 && response.status < 300) {
                        Reauth slot = reauth.get(route.reauthPurpose);
                        if (slot != null && slot.marker.equals(markerUsed)) reauth.remove(route.reauthPurpose);
                    }
                    if ("/api/v1/auth/reauthenticate".equals(target) && response.status == 200) {
                        String purpose = parsedBody == null ? "" : parsedBody.optString("purpose");
                        String nativeToken = response.body.optString("reauth_token");
                        String expires = response.body.optString("expires_at");
                        if (!ApiPolicy.validPurpose(purpose) || !ApiPolicy.TOKEN.matcher(nativeToken).matches()
                                || !expires.endsWith("Z") || expires.length() > 40) {
                            error(call, 502, "invalid_response"); return;
                        }
                        String localMarker = marker();
                        reauth.put(purpose, new Reauth(localMarker, nativeToken));
                        JSObject safe = new JSObject();
                        safe.put("reauth_token", localMarker);
                        safe.put("expires_at", expires);
                        resolve(call, 200, safe);
                        return;
                    }
                    Object safe = response.body == null ? null :
                        (response.status >= 200 && response.status < 300 ? scrub(response.body, target) : response.body);
                    resolve(call, response.status, safe);
                }
            } catch (StaleSessionException ignored) {
                error(call, 0, "cancelled");
            } catch (IOException | JSONException | RuntimeException ignored) {
                // Una llamada en vuelo cancelada quizá ya llegó al servidor;
                // no afirmar rollback, el cliente consulta idempotencia.
                error(call, 0, "network_error");
            }
        });
    }

    private Result exchange(String method, String target, String json, String access,
                            String idem, String reauthToken, Long expectedEpoch) throws IOException, JSONException {
        // target ya validado por ApiPolicy o login dedicado constante.
        Request.Builder request = new Request.Builder()
            .url(origin + target)
            .header("Accept", "application/json")
            .header("Cache-Control", "no-store");
        if (access != null) request.header("Authorization", "Bearer " + access);
        if (idem != null) request.header("Idempotency-Key", idem);
        if (reauthToken != null) request.header("X-Reauth-Token", reauthToken);
        RequestBody data = "GET".equals(method) ? null : RequestBody.create(json == null ? "" : json, JSON);
        request.method(method, data);
        OkHttpClient selected = "GET".equals(method) && (ApiPolicy.BASE + "/health").equals(target) ? healthHttp : http;
        Call networkCall = selected.newCall(request.build());
        Runnable cancel = networkCall::cancel;
        if (expectedEpoch != null && !epochs.register(expectedEpoch, cancel)) {
            throw new StaleSessionException();
        }
        try (Response response = networkCall.execute()) {
            int status = response.code();
            if (status >= 300 && status < 400) return new Result(502, errorBody("invalid_response"));
            if (status == 204) return new Result(status, null);
            ResponseBody body = response.body();
            if (body == null || body.contentType() == null
                    || !"application".equals(body.contentType().type())
                    || !"json".equals(body.contentType().subtype())
                    || body.contentLength() > RESPONSE_LIMIT) {
                return new Result(status >= 400 ? status : 502, errorBody("invalid_response"));
            }
            String raw;
            try (InputStream input = body.byteStream(); ByteArrayOutputStream output = new ByteArrayOutputStream()) {
                byte[] chunk = new byte[8192];
                int read;
                while ((read = input.read(chunk)) != -1) {
                    if (output.size() + read > RESPONSE_LIMIT) throw new IOException("response limit");
                    output.write(chunk, 0, read);
                }
                raw = output.toString(StandardCharsets.UTF_8.name());
            }
            JSONObject content = new JSONObject(raw);
            return new Result(status, status >= 400 ? safeError(content, status, response.header("Retry-After")) : content);
        } finally {
            if (expectedEpoch != null) epochs.finish(cancel);
        }
    }

    private static JSONObject safeError(JSONObject value, int status, String retryAfter) {
        String code = value.optString("code");
        if (!ERROR_CODES.contains(code)) code = status == 401 ? "unauthenticated" : "unavailable";
        JSObject safe = errorBody(code);
        // Solo segundos numéricos acotados aportados por una respuesta HTTPS 429.
        if (status == 429 && retryAfter != null && retryAfter.matches("[0-9]{1,6}")) {
            int seconds = Integer.parseInt(retryAfter);
            if (seconds > 0) safe.put("retry_after", seconds);
        }
        String requestId = value.optString("request_id");
        if (ApiPolicy.UUID_PATTERN.matcher(requestId).matches()) safe.put("request_id", requestId);
        JSONArray fields = value.optJSONArray("fields");
        JSONArray safeFields = new JSONArray();
        if (fields != null) for (int i = 0; i < Math.min(fields.length(), 50); i++) {
            JSONObject field = fields.optJSONObject(i);
            if (field == null) continue;
            String name = field.optString("field"), fieldCode = field.optString("code");
            if (name.matches("^[A-Za-z0-9_.\\[\\]-]{1,120}$") && fieldCode.matches("^[A-Za-z0-9_.-]{1,64}$")) {
                JSObject item = new JSObject();
                item.put("field", name); item.put("code", fieldCode);
                safeFields.put(item);
            }
        }
        safe.put("fields", safeFields);
        return safe;
    }

    private static Map<String, Object> objectFields(JSONObject source) throws JSONException {
        Map<String, Object> result = new HashMap<>();
        Iterator<String> keys = source.keys();
        while (keys.hasNext()) {
            String key = keys.next();
            result.put(key, source.get(key));
        }
        return result;
    }

    /** Defensa adicional frente a una proyección inesperada del servidor. */
    private static Object scrub(Object value, String target) throws JSONException {
        // A preference called "password" is a boolean, not a password secret.
        // Allow it only inside an exact status response via a closed projection;
        // the generic recursive scrub still discards all credential fields.
        if (TelegramStatusProjection.applies(target) && value instanceof JSONObject) {
            JSONObject source = (JSONObject)value;
            JSONObject preferences = source.optJSONObject("preferences");
            if (preferences == null) throw new JSONException("invalid Telegram status");
            JSONObject safe = new JSONObject(TelegramStatusProjection.status(objectFields(source)));
            safe.put("preferences", new JSONObject(TelegramStatusProjection.preferences(objectFields(preferences))));
            return safe;
        }
        if (value instanceof JSONObject) {
            JSONObject source = (JSONObject)value, safe = new JSONObject();
            Iterator<String> iterator = source.keys();
            while (iterator.hasNext()) {
                String key = iterator.next(), lower = key.toLowerCase(Locale.ROOT);
                if ("access_token".equals(lower) || "token_hash".equals(lower) || "authorization".equals(lower)
                    || "session_token".equals(lower) || "csrf".equals(lower) || "csrf_hash".equals(lower)
                    || "password".equals(lower) || "password_hash".equals(lower) || "current_password".equals(lower)
                    || "new_password".equals(lower) || "reauth_token".equals(lower) || "token".equals(lower)
                    || "challenge".equals(lower) || "bot_token".equals(lower)
                    || "webhook_secret".equals(lower) || "telegram_chat_id".equals(lower) || "chat_id".equals(lower)
                    || ("secret".equals(lower) || "otpauth_uri".equals(lower))
                        && !target.equals(ApiPolicy.BASE + "/auth/mfa/enroll")
                    || "recovery_codes".equals(lower)
                        && !target.equals(ApiPolicy.BASE + "/auth/mfa/confirm")
                        && !target.equals(ApiPolicy.BASE + "/auth/mfa/recovery-codes")) continue;
                safe.put(key, scrub(source.get(key), target));
            }
            return safe;
        }
        if (value instanceof JSONArray) {
            JSONArray source = (JSONArray)value, safe = new JSONArray();
            for (int i = 0; i < source.length(); i++) safe.put(scrub(source.get(i), target));
            return safe;
        }
        return value;
    }

    @Override
    protected void handleOnPause() {
        synchronized (mutex) {
            visibilityEpoch++;
            reauth.clear();
            // Switching to an authenticator on the same device must not abort
            // an idle (unprivileged, time-bound) challenge. In-flight login or
            // verification may not publish a session after backgrounding.
            if (bearer == null && (pendingMfa == null || pendingMfa.verifying()
                    || pendingMfa.expired(SystemClock.elapsedRealtime()))) clearLocked();
        }
        super.handleOnPause();
    }

    @Override
    protected void handleOnDestroy() {
        clearSession();
        http.dispatcher().cancelAll();
        executor.shutdownNow();
        super.handleOnDestroy();
    }
}
