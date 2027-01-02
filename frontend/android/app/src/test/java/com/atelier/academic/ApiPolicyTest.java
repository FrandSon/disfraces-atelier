package com.atelier.academic;

import org.junit.Test;
import static org.junit.Assert.*;

public class ApiPolicyTest {
    private final String id="11111111-1111-4111-8111-111111111111";

    @Test public void httpsOriginOnly() {
        assertEquals("https://atelier.example",ApiPolicy.validatedOrigin("https://atelier.example/"));
        assertEquals("",ApiPolicy.validatedOrigin(""));
        assertEquals("",ApiPolicy.validatedOrigin("http://atelier.example"));
        assertEquals("",ApiPolicy.validatedOrigin("https://atelier.example/api/v1"));
        assertEquals("",ApiPolicy.validatedOrigin("https://user@atelier.example"));
        assertEquals("",ApiPolicy.validatedOrigin("https://atelier.example/?secret=x"));
    }

    @Test public void routesAndSecurityMetadata() {
        assertTrue(ApiPolicy.find("GET","/api/v1/health").publicRoute);
        assertNotNull(ApiPolicy.find("POST","/api/v1/auth/android/reset"));
        assertNull(ApiPolicy.find("POST","/api/v1/auth/android/login")); // método dedicado
        assertNull(ApiPolicy.find("POST","/api/v1/auth/login"));
        assertNull(ApiPolicy.find("GET","/api/v1/auth/csrf"));
        assertTrue(ApiPolicy.find("POST","/api/v1/tickets").idempotent);
        assertTrue(ApiPolicy.find("POST","/api/v1/customers").idempotent);
        assertNotNull(ApiPolicy.find("GET","/api/v1/operations/"+id+"?operation=createCustomer"));
        assertEquals("reversePayment",ApiPolicy.find("POST","/api/v1/payments/"+id+"/reverse").reauthPurpose);
        assertTrue(ApiPolicy.find("POST","/api/v1/users").reauthRequired);
        assertFalse(ApiPolicy.find("PATCH","/api/v1/units/"+id).reauthRequired);
        assertTrue(ApiPolicy.validPurpose("settleReturn"));
        assertFalse(ApiPolicy.validPurpose("external"));
    }

    @Test public void mfaAndTelegramKeepDedicatedPublicTransportAndProtectedAccountRoutes() {
        assertNull(ApiPolicy.find("POST","/api/v1/auth/android/login/verify"));
        assertNull(ApiPolicy.find("POST","/api/v1/auth/login/verify"));
        assertNull(ApiPolicy.find("POST","/api/v1/telegram/webhook"));
        for (String path : new String[]{"/auth/mfa", "/auth/telegram"}) {
            assertFalse(ApiPolicy.find("GET", ApiPolicy.BASE + path).publicRoute);
            assertNull(ApiPolicy.find("GET", ApiPolicy.BASE + path + "?code=012345"));
        }
        for (String path : new String[]{"/auth/mfa/enroll","/auth/mfa/confirm","/auth/mfa/disable",
                "/auth/mfa/recovery-codes","/auth/telegram/link/confirm"}) {
            ApiPolicy.Route route = ApiPolicy.find("POST",ApiPolicy.BASE + path);
            assertNotNull(route);
            assertFalse(route.publicRoute);
            assertFalse(route.reauthRequired);
        }
        for (String path : new String[]{"/auth/telegram/link/start","/auth/telegram/link/remove"}) {
            ApiPolicy.Route route = ApiPolicy.find("POST", ApiPolicy.BASE + path);
            assertTrue(route.reauthRequired);
            assertEquals("manageTelegram",route.reauthPurpose);
            assertFalse(route.publicRoute);
        }
        ApiPolicy.Route preferences = ApiPolicy.find("PATCH",ApiPolicy.BASE + "/auth/telegram/preferences");
        assertTrue(preferences.reauthRequired);
        assertEquals("manageTelegram",preferences.reauthPurpose);
        assertTrue(ApiPolicy.validPurpose("manageTelegram"));
        assertNull(ApiPolicy.find("PUT",ApiPolicy.BASE + "/auth/telegram/preferences"));
    }

    @Test public void rejectArbitraryPathsAndMethods() {
        assertNull(ApiPolicy.find("GET","https://other.example/api/v1/health"));
        assertNull(ApiPolicy.find("GET","//other.example/api/v1/health"));
        assertNull(ApiPolicy.find("GET","/api/v1/health#fragment"));
        assertNull(ApiPolicy.find("GET","/api/v1/%2e%2e/health"));
        assertNull(ApiPolicy.find("GET","/api/v1/../health"));
        assertNull(ApiPolicy.find("GET","/api/v1/health?foo=bar"));
        assertNull(ApiPolicy.find("DELETE","/api/v1/tickets/"+id));
        assertNull(ApiPolicy.find("GET","/api/v1/tickets/not-a-uuid"));
    }

    @Test public void allowOnlyDeclaredUniqueQueryKeys() {
        assertNotNull(ApiPolicy.find("GET","/api/v1/units?model_id=13f27a11-436a-4f69-b548-f4da41bdbf71"));
        assertNotNull(ApiPolicy.find("GET","/api/v1/units?size=M&category=Danza%20moderna&limit=25"));
        assertNull(ApiPolicy.find("GET","/api/v1/units?limit=1&limit=2"));
        assertNull(ApiPolicy.find("GET","/api/v1/units?unknown=1"));
        assertNull(ApiPolicy.find("GET","/api/v1/units?category=%0D"));
        assertNull(ApiPolicy.find("GET","/api/v1/units?size="));
    }
}
