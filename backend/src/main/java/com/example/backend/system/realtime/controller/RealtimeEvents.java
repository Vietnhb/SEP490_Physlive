package com.example.backend.system.realtime.controller;

import com.example.backend.system.realtime.dto.RealtimeEvent;
import com.example.backend.system.realtime.dto.RealtimeViewer;
import jakarta.annotation.PreDestroy;
import java.io.IOException;
import java.time.Instant;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.atomic.AtomicLong;
import java.util.function.Function;
import org.springframework.transaction.event.TransactionalEventListener;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;
import org.springframework.web.servlet.mvc.method.annotation.SseEmitter;

@Component
public class RealtimeEvents {
    private static final long STREAM_TIMEOUT_MS = 30L * 60L * 1000L;
    /** Counted from the clock: after a restart a page never meets the number it already had and takes nothing for missed. */
    private final AtomicLong revision = new AtomicLong(System.currentTimeMillis());
    private final AtomicLong supportRevision = new AtomicLong();
    private final Map<SseEmitter, RealtimeViewer> emitters = new ConcurrentHashMap<>();
    /** One sender keeps the events in order, and the request that caused a change never waits for the readers. */
    private final ExecutorService sender = Executors.newSingleThreadExecutor(runnable -> {
        Thread thread = new Thread(runnable, "realtime-sender");
        thread.setDaemon(true);
        return thread;
    });

    @PreDestroy
    void stop() { sender.shutdownNow(); }

    public long currentSupportRevision() { return supportRevision.get(); }

    public SseEmitter connect(RealtimeViewer viewer) {
        SseEmitter emitter = new SseEmitter(STREAM_TIMEOUT_MS);
        emitters.put(emitter, viewer);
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

    public void publish(String path, String clientId) { publish(path, clientId, RealtimeViewer.UNKNOWN); }

    public void publish(String path, String clientId, RealtimeViewer by) {
        if (path != null && path.matches("/api/(?:appeals|admin/appeals|support)(?:/.*)?")) supportRevision.incrementAndGet();
        RealtimeEvent change = new RealtimeEvent(revision.incrementAndGet(), path, clientId, Instant.now());
        // whoever it does not concern only keeps count, so that a reconnection knows nothing was missed
        broadcast(viewer -> path == null || viewer.concernedBy(path, by)
                ? SseEmitter.event().id(Long.toString(change.revision())).name("change").data(change)
                : SseEmitter.event().id(Long.toString(change.revision())).name("revision").data(change.revision()));
    }

    @TransactionalEventListener(phase = org.springframework.transaction.event.TransactionPhase.AFTER_COMMIT, fallbackExecution = true)
    public void onChange(RealtimeEvent.Change change) {
        var request = org.springframework.web.context.request.RequestContextHolder.getRequestAttributes();
        publish(change.path(), change.clientId(), RealtimeViewer.of(request == null ? null
                : request.getAttribute(RealtimeViewer.USER_ATTRIBUTE, org.springframework.web.context.request.RequestAttributes.SCOPE_REQUEST)));
    }

    @Scheduled(fixedDelay = 15_000)
    public void heartbeat() {
        broadcast(viewer -> SseEmitter.event().name("heartbeat").data(Instant.now().toString()));
    }

    private void broadcast(Function<RealtimeViewer, SseEmitter.SseEventBuilder> event) {
        if (emitters.isEmpty() || sender.isShutdown()) return;
        sender.execute(() -> emitters.forEach((emitter, viewer) -> send(emitter, event.apply(viewer))));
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
