package com.atelier.academic;

import org.junit.Test;
import java.util.HashMap;
import java.util.Map;

import static org.junit.Assert.*;

public class TelegramStatusProjectionTest {
    @Test public void secretLikePreferenceNameOnlyAllowsBoolean() {
        Map<String,Object> input = new HashMap<>();
        input.put("login", true);
        input.put("suspicious", false);
        input.put("password", true);
        input.put("two_factor", false);
        input.put("bot_token", "synthetic-not-a-token");
        Map<String,Boolean> projected = TelegramStatusProjection.preferences(input);
        assertEquals(Boolean.TRUE, projected.get("password"));
        assertEquals(4, projected.size());
        assertFalse(projected.containsKey("bot_token"));
        input.put("password", "synthetic-password");
        assertThrows(IllegalArgumentException.class, () -> TelegramStatusProjection.preferences(input));
    }
    @Test public void statusProjectionOnlyOnExactAllowlistedPaths() {
        assertTrue(TelegramStatusProjection.applies(ApiPolicy.BASE + "/auth/telegram"));
        assertTrue(TelegramStatusProjection.applies(ApiPolicy.BASE + "/auth/telegram/preferences"));
        assertTrue(TelegramStatusProjection.applies(ApiPolicy.BASE + "/auth/telegram/link/confirm"));
        assertTrue(TelegramStatusProjection.applies(ApiPolicy.BASE + "/auth/telegram/link/remove"));
        assertFalse(TelegramStatusProjection.applies(ApiPolicy.BASE + "/auth/telegram/link/start"));
        assertFalse(TelegramStatusProjection.applies(ApiPolicy.BASE + "/auth/password"));
        assertFalse(TelegramStatusProjection.applies(ApiPolicy.BASE + "/auth/telegram?arbitrary=1"));
        Map<String,Object> input = new HashMap<>();
        input.put("available",true); input.put("linked",true); input.put("pending",false);
        input.put("chat_id",123L); input.put("password","synthetic-password");
        assertEquals(3,TelegramStatusProjection.status(input).size());
    }
}
