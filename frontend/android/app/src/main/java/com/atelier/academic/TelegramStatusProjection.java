package com.atelier.academic;

import java.util.LinkedHashMap;
import java.util.Map;

/** Strict boolean projection for status only; never exposes chat ID or credentials. */
final class TelegramStatusProjection {
    private static final String[] STATUS = {"available", "linked", "pending"};
    private static final String[] PREFS = {"login", "suspicious", "password", "two_factor"};

    private TelegramStatusProjection() {}

    static boolean applies(String target) {
        return (ApiPolicy.BASE + "/auth/telegram").equals(target)
            || (ApiPolicy.BASE + "/auth/telegram/link/confirm").equals(target)
            || (ApiPolicy.BASE + "/auth/telegram/link/remove").equals(target)
            || (ApiPolicy.BASE + "/auth/telegram/preferences").equals(target);
    }

    static Map<String, Boolean> status(Map<String, ?> input) {
        return requiredBooleans(input, STATUS);
    }

    static Map<String, Boolean> preferences(Map<String, ?> input) {
        return requiredBooleans(input, PREFS);
    }

    private static Map<String, Boolean> requiredBooleans(Map<String, ?> input, String[] names) {
        Map<String, Boolean> result = new LinkedHashMap<>();
        for (String name : names) {
            Object value = input.get(name);
            if (!(value instanceof Boolean)) throw new IllegalArgumentException("invalid Telegram status");
            result.put(name, (Boolean)value);
        }
        return result;
    }
}
