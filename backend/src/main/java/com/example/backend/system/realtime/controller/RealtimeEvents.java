package com.example.backend.system.realtime.controller;

import com.example.backend.system.realtime.dto.RealtimeEvent;
import jakarta.annotation.PreDestroy;
import java.io.IOException;
import java.time.Instant;
import java.util.Set;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.atomic.AtomicLong;
import java.util.function.Supplier;
import org.springframework.transaction.event.TransactionalEventListener;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;
import org.springframework.web.servlet.mvc.method.annotation.SseEmitter;

@Component
public class RealtimeEvents {
    private static final long STREAM_TIMEOUT_MS = 30L * 60L * 1000L;
    private final AtomicLong revision = new AtomicLong();
    private final AtomicLong supportRevision = new AtomicLong();
    private final Set<SseEmitter> emitters = ConcurrentHashMap.newKeySet();
    /** One sender keeps the events in order, and the request that caused a change never waits for the readers. */
    private final ExecutorService sender = Executors.newSingleThreadExecutor(runnable -> {
        Thread thread = new Thread(runnable, "realtime-sender");
        thread.setDaemon(true);
        return thread;
    });

    @PreDestroy
    void stop() { sender.shutdownNow(); }

    public long currentSupportRevision() { return supportRevision.get(); }

    public SseEmitter connect() {
        SseEmitter emitter = new SseEmitter(STREAM_TIMEOUT_MS);
        emitters.add(emitter);
        Runnable remove = () -> emitters.remove(emitter);
        emitter.onCompletion(remove);
        // ended here, the browser just reconnects; left to the container it would be reported as a failed request
        emitter.onTimeout(() -> { remove.run(); emitter.complete(); });
        emitter.onError(error -> remove.run());
        try {
            emitter.send(SseEmitter.event().name("ready").data(revision.get()).reconnectTime(1_000));
        } catch (IOException | IllegalStateException gone) {
            remove.run();
        }
        return emitter;
    }

    public void publish(String path, String clientId) {
        if (path != null && path.matches("/api/(?:appeals|admin/appeals|support)(?:/.*)?")) supportRevision.incrementAndGet();
        RealtimeEvent change = new RealtimeEvent(revision.incrementAndGet(), path, clientId, Instant.now());
        broadcast(() -> SseEmitter.event().id(Long.toString(change.revision())).name("change").data(change));
    }

    @TransactionalEventListener(phase = org.springframework.transaction.event.TransactionPhase.AFTER_COMMIT, fallbackExecution = true)
    public void onChange(RealtimeEvent.Change change) {
        publish(change.path(), change.clientId());
    }

    @Scheduled(fixedDelay = 15_000)
    public void heartbeat() {
        broadcast(() -> SseEmitter.event().name("heartbeat").data(Instant.now().toString()));
    }

    private void broadcast(Supplier<SseEmitter.SseEventBuilder> event) {
        if (emitters.isEmpty() || sender.isShutdown()) return;
        sender.execute(() -> emitters.forEach(emitter -> send(emitter, event.get())));
    }

    /**
     * A reader that left is only forgotten: the container ends its request. Completing it from here throws, and that
     * used to stop the loop, so everyone after a closed tab missed the event.
     */
    private void send(SseEmitter emitter, SseEmitter.SseEventBuilder event) {
        try {
            emitter.send(event);
        } catch (IOException | IllegalStateException gone) {
            emitters.remove(emitter);
        }
    }
}
