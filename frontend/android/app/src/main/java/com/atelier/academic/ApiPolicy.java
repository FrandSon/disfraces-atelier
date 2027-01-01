package com.atelier.academic;

import java.net.URI;
import java.net.URLDecoder;
import java.nio.charset.StandardCharsets;
import java.util.Arrays;
import java.util.Collections;
import java.util.HashSet;
import java.util.Set;
import java.util.regex.Pattern;

/** Interfaz nativa estrecha: solo métodos/rutas/consultas del contrato Atelier. */
final class ApiPolicy {
    static final String UUID = "[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}";
    static final Pattern UUID_PATTERN = Pattern.compile("^" + UUID + "$");
    static final Pattern TOKEN = Pattern.compile("^[A-Za-z0-9_-]{43}$");
    static final String BASE = "/api/v1";

    static final class Route {
        final String method;
        final Pattern pattern;
        final Set<String> queryKeys;
        final boolean publicRoute;
        final boolean idempotent;
        final String reauthPurpose;
        final boolean reauthRequired;

        Route(String method, String path, String query, boolean publicRoute,
              boolean idempotent, String reauthPurpose, boolean reauthRequired) {
            this.method = method;
            pattern = Pattern.compile("^" + BASE + path.replace("{id}", UUID) + "$");
            this.queryKeys = query.isEmpty() ? Collections.emptySet()
                : new HashSet<>(Arrays.asList(query.split(",")));
            this.publicRoute = publicRoute;
            this.idempotent = idempotent;
            this.reauthPurpose = reauthPurpose;
            this.reauthRequired = reauthRequired;
        }
    }

    private static Route get(String path, String query) {
        return new Route("GET", path, query, false, false, null, false);
    }

    private static Route write(String m, String path, boolean idem, String reauth, boolean required) {
        return new Route(m, path, "", false, idem, reauth, required);
    }

    // Login y verificación MFA tienen métodos dedicados, no están en el transporte genérico.
    // No incluir /auth/login, /auth/reset ni /auth/csrf (solo navegador).
    private static final Route[] ROUTES = {
        new Route("GET", "/health", "", true, false, null, false),
        new Route("POST", "/auth/android/reset", "", true, false, null, false),
        get("/auth/me", ""),
        write("POST", "/auth/logout", false, null, false),
        write("POST", "/auth/password", false, null, false),
        write("POST", "/auth/reauthenticate", false, null, false),
        get("/auth/mfa", ""),
        write("POST", "/auth/mfa/enroll", false, null, false),
        write("POST", "/auth/mfa/confirm", false, null, false),
        write("POST", "/auth/mfa/disable", false, null, false),
        write("POST", "/auth/mfa/recovery-codes", false, null, false),
        get("/auth/telegram", ""),
        write("POST", "/auth/telegram/link/start", false, "manageTelegram", true),
        write("POST", "/auth/telegram/link/confirm", false, null, false),
        write("POST", "/auth/telegram/link/remove", false, "manageTelegram", true),
        write("PATCH", "/auth/telegram/preferences", false, "manageTelegram", true),
        get("/users", "active,cursor,limit"),
        write("POST", "/users", false, "createUser", true),
        write("PATCH", "/users/{id}", false, "updateUser", true),
        write("POST", "/users/{id}/unlock", false, "unlockUser", true),
        write("POST", "/users/{id}/reset", false, "resetUser", true),
        write("POST", "/customers", true, null, false),
        get("/customers", "cursor,limit"),
        get("/customers/{id}", ""),
        get("/models", "category,cursor,limit"),
        write("POST", "/models", false, null, false),
        write("PATCH", "/models/{id}", false, "updateModel", true),
        get("/units", "model_id,sku,size,category,state,from,to,cursor,limit"),
        write("POST", "/units", false, "createUnit", false),
        get("/units/{id}", ""),
        write("PATCH", "/units/{id}", false, "updateUnit", false),
        write("POST", "/units/{id}/components", false, "createComponent", true),
        write("PATCH", "/units/{id}/components/{id}", false, "updateComponent", true),
        get("/tariffs", "model_id,cursor,limit"),
        write("POST", "/tariffs", false, "createTariff", true),
        write("POST", "/quotes", false, null, false),
        write("POST", "/tickets", true, null, false),
        get("/tickets", "status,affected,from,to,customer_id,cursor,limit"),
        get("/tickets/{id}", "payments_cursor,payments_limit"),
        write("POST", "/tickets/{id}/cancel", true, null, false),
        write("POST", "/tickets/{id}/deliver", true, null, false),
        write("POST", "/tickets/{id}/extend", true, null, false),
        write("POST", "/tickets/{id}/reassign", true, null, false),
        write("POST", "/tickets/{id}/return", true, null, false),
        get("/returns/{id}", ""),
        write("POST", "/returns/{id}/settle", true, "settleReturn", false),
        write("POST", "/payments/{id}/reverse", true, "reversePayment", true),
        get("/dashboard", "from,to,cursor,limit"),
        get("/audit", "from,to,actor_id,action,result,cursor,limit"),
        get("/operations/{id}", "operation")
    };

    private ApiPolicy() {}

    static String validatedOrigin(String raw) {
        if (raw == null || raw.isEmpty()) return "";
        try {
            URI uri = new URI(raw);
            String path = uri.getRawPath();
            if (!"https".equals(uri.getScheme()) || uri.getHost() == null
                    || uri.getRawAuthority() == null || uri.getUserInfo() != null
                    || uri.getRawQuery() != null || uri.getRawFragment() != null
                    || !("".equals(path) || "/".equals(path))
                    || (uri.getPort() != -1 && (uri.getPort() < 1 || uri.getPort() > 65535))) {
                return "";
            }
            return "https://" + uri.getRawAuthority();
        } catch (Exception ignored) {
            return "";
        }
    }

    static Route find(String method, String target) {
        if (method == null || target == null || target.length() > 4096
                || !target.startsWith(BASE + "/") || target.indexOf('\\') >= 0) return null;
        try {
            URI uri = new URI(target);
            if (uri.isAbsolute() || uri.getRawAuthority() != null || uri.getRawFragment() != null) return null;
            String path = uri.getRawPath(), query = uri.getRawQuery();
            // No codificar segmentos de ruta; evita ambigüedad de traversal y host.
            if (path == null || path.indexOf('%') >= 0) return null;
            for (Route route : ROUTES) {
                if (route.method.equals(method) && route.pattern.matcher(path).matches()) {
                    return validQuery(route, query) ? route : null;
                }
            }
        } catch (Exception ignored) {
            // Fail closed; no devolver target ni detalles.
        }
        return null;
    }

    private static boolean validQuery(Route route, String query) throws Exception {
        if (query == null) return true;
        if (query.isEmpty() || query.length() > 2048 || route.queryKeys.isEmpty()) return false;
        Set<String> seen = new HashSet<>();
        for (String pair : query.split("&", -1)) {
            int equal = pair.indexOf('=');
            if (equal <= 0) return false;
            String key = URLDecoder.decode(pair.substring(0, equal), "UTF-8");
            String value = URLDecoder.decode(pair.substring(equal + 1), "UTF-8");
            if (!route.queryKeys.contains(key) || !seen.add(key) || value.isEmpty()
                    || value.length() > 512 || value.codePoints().anyMatch(Character::isISOControl)) return false;
        }
        return true;
    }

    static boolean validPurpose(String purpose) {
        if (purpose == null) return false;
        for (Route route : ROUTES) if (purpose.equals(route.reauthPurpose)) return true;
        return false;
    }
}
