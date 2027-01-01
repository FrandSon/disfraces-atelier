package com.atelier.academic;

import org.junit.Test;
import static org.junit.Assert.*;

public class PendingMfaTest {
    @Test public void acceptsLocalMarkerOnlyAndAtMostOneVerificationAtOnce() {
        PendingMfa pending = new PendingMfa("marker", "server", 0);
        assertFalse(pending.claim("server", 1));
        assertTrue(pending.claim("marker", 1));
        assertTrue(pending.verifying());
        assertFalse(pending.claim("marker", 2));
        pending.finish(); // server denied a verified attempt, may correct code
        assertTrue(pending.claim("marker", 3));
    }

    @Test public void expiredMarkerCannotBeReopened() {
        PendingMfa pending = new PendingMfa("marker", "server", 100);
        assertTrue(pending.claim("marker", 100 + PendingMfa.MAX_AGE_MS - 1));
        pending.finish();
        assertTrue(pending.expired(100 + PendingMfa.MAX_AGE_MS));
        assertFalse(pending.claim("marker", 100 + PendingMfa.MAX_AGE_MS));
    }
}
