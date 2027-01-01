package com.atelier.academic;

import java.util.concurrent.TimeUnit;

/** A single ephemeral pre-session secret. All transitions are guarded by the plugin mutex. */
final class PendingMfa {
    static final long MAX_AGE_MS = TimeUnit.MINUTES.toMillis(5);
    final String marker, challenge;
    private final long receivedAtMs;
    private boolean verifying;

    PendingMfa(String marker, String challenge, long receivedAtMs) {
        this.marker = marker;
        this.challenge = challenge;
        this.receivedAtMs = receivedAtMs;
    }

    boolean expired(long nowMs) {
        return nowMs - receivedAtMs >= MAX_AGE_MS;
    }

    boolean claim(String localMarker, long nowMs) {
        if (expired(nowMs) || verifying || !marker.equals(localMarker)) return false;
        verifying = true;
        return true;
    }

    boolean verifying() { return verifying; }

    void finish() { verifying = false; }
}
