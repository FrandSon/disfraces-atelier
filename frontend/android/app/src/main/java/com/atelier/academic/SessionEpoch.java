package com.atelier.academic;

import java.util.HashSet;
import java.util.Set;

/** Registro acotado por los workers activos; invalida trabajo de sesión obsoleto. */
final class SessionEpoch {
    private long epoch;
    private final Set<Runnable> cancellations = new HashSet<>();

    synchronized long current() { return epoch; }

    // Registrar antes de Call.execute(): invalidar entre ambos cancela antes de red.
    synchronized boolean register(long expected, Runnable cancel) {
        if (epoch != expected) return false;
        cancellations.add(cancel);
        return true;
    }

    synchronized void finish(Runnable cancel) { cancellations.remove(cancel); }

    synchronized long invalidate() {
        long next = ++epoch;
        for (Runnable cancel : cancellations) {
            try { cancel.run(); } catch (RuntimeException ignored) { /* best effort */ }
        }
        cancellations.clear();
        return next;
    }
}
