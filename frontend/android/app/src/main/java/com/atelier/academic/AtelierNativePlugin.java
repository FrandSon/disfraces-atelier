package com.atelier.academic;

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
 * reautenticación; no usa WebView cookies, Preferences, archivos ni logs.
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

    private long clearLocked() {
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
                if (response.status != 200) {
                    resolve(call, response.status, response.body);
                    return;
                }
                JSONObject body = response.body;
                String raw = body.optString("access_token", "");
                String userId = body.optString("user_id", ""), role = body.optString("role", "");
                String expiresAt = body.optString("expires_at", "");
                if (!ApiPolicy.TOKEN.matcher(raw).matches() || !ApiPolicy.UUID_PATTERN.matcher(userId).matches()
                        || !("empleado".equals(role) || "administrador".equals(role))
                        || !(body.opt("must_reset") instanceof Boolean)
                        || !expiresAt.endsWith("Z") || expiresAt.length() > 40
                        || body.optInt("idle_seconds", -1) != 1800) {
                    error(call, 502, "invalid_response");
                    return;
                }
                synchronized (mutex) {
                    if (epochs.current() != attempt) { error(call, 0, "cancelled"); return; }
                    bearer = raw;
                    // Respuesta construida por lista explícita: no token, no cookie.
                    JSObject safe = new JSObject();
                    safe.put("user_id", userId);
                    safe.put("role", role);
                    safe.put("must_reset", body.optBoolean("must_reset"));
                    safe.put("expires_at", expiresAt);
                    safe.put("idle_seconds", 1800);
                    resolve(call, 200, safe);
                }
            } catch (StaleSessionException ignored) {
                error(call, 0, "cancelled");
            } catch (IOException | JSONException | RuntimeException ignored) {
                error(call, 0, "unavailable");
            }
        });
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
        final long session;
        synchronized (mutex) {
            secret = route.publicRoute ? null : bearer;
            if (logout || reset) {
                // Purga aun sin red, credencial remota se usa solo en ESTA petición.
                clearLocked();
            }
            session = epochs.current();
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
                Result response = exchange(method, target, body, secret, key, reauthSecret, expected);
                synchronized (mutex) {
                    // No entregar datos privados a una sesión nueva o cerrada.
                    if (!logout && (!route.publicRoute || reset) && epochs.current() != session) {
                        // Ya ejecutada: no afirmar cancelación/rollback del efecto remoto.
                        error(call, 0, "network_error"); return;
                    }
                    if (!route.publicRoute && !logout && response.status == 401 && epochs.current() == session) clearLocked();
                    if ("/api/v1/auth/password".equals(target) && response.status == 204 && epochs.current() == session) clearLocked();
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
                        (response.status >= 200 && response.status < 300 ? scrub(response.body) : response.body);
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

    /** Defensa adicional frente a una proyección inesperada del servidor. */
    private static Object scrub(Object value) throws JSONException {
        if (value instanceof JSONObject) {
            JSONObject source = (JSONObject)value, safe = new JSONObject();
            Iterator<String> iterator = source.keys();
            while (iterator.hasNext()) {
                String key = iterator.next(), lower = key.toLowerCase(Locale.ROOT);
                if ("access_token".equals(lower) || "token_hash".equals(lower) || "authorization".equals(lower)
                    || "session_token".equals(lower) || "csrf".equals(lower) || "csrf_hash".equals(lower)
                    || "password".equals(lower) || "password_hash".equals(lower) || "current_password".equals(lower)
                    || "new_password".equals(lower) || "reauth_token".equals(lower) || "token".equals(lower)) continue;
                safe.put(key, scrub(source.get(key)));
            }
            return safe;
        }
        if (value instanceof JSONArray) {
            JSONArray source = (JSONArray)value, safe = new JSONArray();
            for (int i = 0; i < source.length(); i++) safe.put(scrub(source.get(i)));
            return safe;
        }
        return value;
    }

    @Override
    protected void handleOnDestroy() {
        clearSession();
        http.dispatcher().cancelAll();
        executor.shutdownNow();
        super.handleOnDestroy();
    }
}
