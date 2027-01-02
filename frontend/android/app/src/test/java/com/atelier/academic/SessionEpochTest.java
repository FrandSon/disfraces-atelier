package com.atelier.academic;
import java.util.concurrent.atomic.AtomicInteger;
import org.junit.Test;
import static org.junit.Assert.*;

public class SessionEpochTest {
    @Test public void staleQueuedWorkCannotRegister() {
        SessionEpoch epoch=new SessionEpoch();
        long captured=epoch.current();
        epoch.invalidate(); // logout/clear precede worker execution
        AtomicInteger cancels=new AtomicInteger();
        assertFalse(epoch.register(captured,cancels::incrementAndGet));
        assertEquals(0,cancels.get());
    }
    @Test public void registeredNetworkCallCancelledOnClear() {
        SessionEpoch epoch=new SessionEpoch();
        AtomicInteger cancels=new AtomicInteger();
        assertTrue(epoch.register(epoch.current(),cancels::incrementAndGet));
        epoch.invalidate();
        epoch.invalidate();
        assertEquals(1,cancels.get());
    }
    @Test public void completedCallNotCancelledAndNewEpochCanRegister() {
        SessionEpoch epoch=new SessionEpoch();
        AtomicInteger cancels=new AtomicInteger();
        Runnable completed=cancels::incrementAndGet;
        assertTrue(epoch.register(epoch.current(),completed));
        epoch.finish(completed);
        long current=epoch.invalidate();
        assertEquals(0,cancels.get());
        assertTrue(epoch.register(current,cancels::incrementAndGet));
        epoch.invalidate();
        assertEquals(1,cancels.get());
    }
}
