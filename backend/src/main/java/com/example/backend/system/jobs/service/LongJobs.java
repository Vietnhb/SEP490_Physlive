package com.example.backend.system.jobs.service;

import com.example.backend.base.web.controller.GlobalExceptionHandler;
import com.example.backend.base.web.dto.ErrorResponse;
import com.example.backend.exception.ApiException;
import com.example.backend.system.account.model.entity.User;
import com.example.backend.system.account.service.CurrentUserService;
import com.example.backend.system.realtime.controller.RealtimeChangePublisher;
import com.example.backend.system.realtime.controller.RealtimeEvents;
import com.example.backend.system.realtime.controller.RealtimeMutationFilter;
import com.example.backend.system.realtime.dto.RealtimeViewer;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.node.ObjectNode;
import jakarta.annotation.PreDestroy;
import jakarta.servlet.http.HttpServletRequest;
import java.io.IOException;
import java.time.Duration;
import java.time.Instant;
import java.util.Comparator;
import java.util.Map;
import java.util.Optional;
import java.util.Set;
import java.util.UUID;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.function.Supplier;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.security.core.context.SecurityContextImpl;
import org.springframework.stereotype.Service;
import org.springframework.web.context.request.RequestContextHolder;
import org.springframework.web.context.request.ServletRequestAttributes;
import org.springframework.web.servlet.mvc.method.annotation.SseEmitter;

/**
 * Work that takes longer than a page can be trusted to stay open: asking the AI, writing a file of accounts. The page
 * names the work with an id of its own and is answered at once; the work goes on here whether the page is reloaded,
 * left or lost with its computer, and whoever comes back finds it by that id, or as their latest work.
 *
 * <p>The same id never starts the work twice, so a request sent again after a broken connection costs nothing more.
 * Results are kept in memory only: a restart of the server loses them, and the page then says so.
 */
@Slf4j
@Service
@RequiredArgsConstructor
public class LongJobs {
    /** Names the work. Without it the request is answered when the work is done, as before. */
    public static final String ID_HEADER = "X-PhysLive-Job";
    private static final int RUNNING_PER_PERSON = 3;
    private static final Duration KEPT = Duration.ofHours(12);
    /** After the page has taken the result, long enough for a second tab that waited for the same work. */
    private static final Duration KEPT_TAKEN = Duration.ofMinutes(10);
    private static final long KEPT_BYTES = 128L * 1024 * 1024;
    private static final long WATCH_MS = 10L * 60 * 1000;

    private record Answer(int status, byte[] body, Instant at) { }

    private static final class Job {
        final UUID id;
        final Integer owner;
        final String kind;
        final byte[] asked;
        final Instant startedAt = Instant.now();
        final Set<SseEmitter> watchers = ConcurrentHashMap.newKeySet();
        volatile Answer answer;
        volatile Instant takenAt;

        Job(UUID id, Integer owner, String kind, byte[] asked) { this.id = id; this.owner = owner; this.kind = kind; this.asked = asked; }

        boolean over(Instant now) {
            Instant taken = takenAt;
            Answer done = answer;
            return taken != null && taken.plus(KEPT_TAKEN).isBefore(now) || done != null && done.at().plus(KEPT).isBefore(now);
        }
    }

    private final Map<UUID, Job> jobs = new ConcurrentHashMap<>();
    private final ExecutorService workers = Executors.newVirtualThreadPerTaskExecutor();
    private final ObjectMapper json;
    private final CurrentUserService currentUser;
    private final GlobalExceptionHandler errors;
    private final RealtimeEvents realtime;

    @PreDestroy
    void stop() { workers.shutdownNow(); }

    /**
     * Does the work: here and now without an id; with one, apart from the request, which is answered 202 at once.
     * {@code asked} is what a page needs to show the work again after a reload.
     */
    public ResponseEntity<Object> run(UUID id, String kind, Object asked, Supplier<?> work) {
        if (id == null) return ResponseEntity.ok(work.get());
        User owner = currentUser.requireCurrentUser();
        Job job = new Job(id, owner.getId(), kind, bytes(asked));
        synchronized (jobs) {
            Job known = jobs.get(id);
            if (known != null) {
                if (!known.owner.equals(owner.getId())) throw ApiException.conflict("Mã công việc đã được dùng.");
                return accepted(id);
            }
            if (jobs.values().stream().filter(other -> other.answer == null && other.owner.equals(owner.getId())).count() >= RUNNING_PER_PERSON)
                throw new ApiException(HttpStatus.TOO_MANY_REQUESTS, "Bạn đang có nhiều việc chưa xong. Hãy chờ một việc hoàn tất rồi thử lại.");
            jobs.put(id, job);
        }
        var signedIn = new SecurityContextImpl(SecurityContextHolder.getContext().getAuthentication());
        HttpServletRequest request = RequestContextHolder.getRequestAttributes() instanceof ServletRequestAttributes attributes ? attributes.getRequest() : null;
        String path = request == null ? null : request.getRequestURI();
        String client = request == null ? null : request.getHeader(RealtimeMutationFilter.CLIENT_ID_HEADER);
        // nothing has changed yet: the change is told when the work is done
        if (request != null) request.setAttribute(RealtimeChangePublisher.PUBLISHED_ATTRIBUTE, true);
        try {
            workers.execute(() -> {
                SecurityContextHolder.setContext(signedIn);
                try { finish(job, work, path, client, RealtimeViewer.of(owner)); }
                finally { SecurityContextHolder.clearContext(); }
            });
        } catch (java.util.concurrent.RejectedExecutionException stopping) {
            jobs.remove(id);
            throw ApiException.unavailable("Máy chủ đang khởi động lại. Vui lòng thử lại sau ít phút.");
        }
        return accepted(id);
    }

    private static ResponseEntity<Object> accepted(UUID id) { return ResponseEntity.accepted().body(Map.of("jobId", id)); }

    private void finish(Job job, Supplier<?> work, String path, String client, RealtimeViewer by) {
        Answer answer;
        try {
            answer = new Answer(200, bytes(work.get()), Instant.now());
        } catch (Throwable failed) { // NOSONAR: whatever went wrong, the waiting page has to be told
            ResponseEntity<?> told = refusal(job, failed);
            answer = new Answer(told.getStatusCode().value(), bytes(told.getBody()), Instant.now());
        }
        job.answer = answer;
        job.watchers.forEach(this::tellDone);
        if (answer.status() < 400 && path != null) realtime.publish(path, client, by);
    }

    private ResponseEntity<?> refusal(Job job, Throwable failed) {
        if (failed instanceof ApiException known) return errors.handleApiException(known);
        if (failed instanceof DataIntegrityViolationException conflict) return errors.handleConflict(conflict);
        log.error("Job {} of kind {} failed", job.id, job.kind, failed);
        return ResponseEntity.internalServerError().body(new ErrorResponse(500, "Máy chủ gặp lỗi. Vui lòng thử lại sau"));
    }

    /** Where one work stands, with its result once there is one. */
    public ObjectNode state(UUID id) { return describe(mine(id)); }

    /** The newest work of a kind the signed-in person started and has not taken the result of; empty when there is none. */
    public Optional<ObjectNode> latest(String kindPrefix) {
        Integer owner = currentUser.requireCurrentUser().getId();
        Instant now = Instant.now();
        return jobs.values().stream()
                .filter(job -> job.owner.equals(owner) && job.takenAt == null && !job.over(now) && job.kind.startsWith(kindPrefix))
                .max(Comparator.comparing((Job job) -> job.startedAt)).map(this::describe);
    }

    /** The page has the result, or no longer wants it: the work is not offered again. */
    public void taken(UUID id) {
        Job job = mine(id);
        if (job.takenAt == null) job.takenAt = Instant.now();
    }

    /** Says "done" once, when the work is; until then a sign of life keeps the connection open. */
    public SseEmitter watch(UUID id) {
        Job job = mine(id);
        SseEmitter watcher = new SseEmitter(WATCH_MS);
        job.watchers.add(watcher);
        Runnable leave = () -> job.watchers.remove(watcher);
        watcher.onCompletion(leave);
        watcher.onTimeout(() -> { leave.run(); watcher.complete(); });
        watcher.onError(error -> leave.run());
        send(job, watcher, "waiting");
        // finished between being found and being watched
        if (job.answer != null) tellDone(watcher);
        return watcher;
    }

    private void tellDone(SseEmitter watcher) {
        try {
            watcher.send(SseEmitter.event().name("done").data(""));
            watcher.complete();
        } catch (IOException | IllegalStateException gone) {
            log.debug("A page that waited for a result has left");
        }
    }

    private static void send(Job job, SseEmitter watcher, String event) {
        try { watcher.send(SseEmitter.event().name(event).data("")); }
        catch (IOException | IllegalStateException gone) { job.watchers.remove(watcher); }
    }

    @Scheduled(fixedDelay = 15_000)
    void signOfLife() {
        jobs.values().stream().filter(job -> job.answer == null).forEach(job -> job.watchers.forEach(watcher -> send(job, watcher, "waiting")));
    }

    @Scheduled(fixedDelay = 60_000)
    void forget() {
        Instant now = Instant.now();
        jobs.values().removeIf(job -> job.answer != null && job.over(now));
        long[] size = { jobs.values().stream().mapToLong(LongJobs::size).sum() };
        if (size[0] <= KEPT_BYTES) return;
        jobs.values().stream().filter(job -> job.answer != null).sorted(Comparator.comparing(job -> job.startedAt)).toList().forEach(job -> {
            if (size[0] <= KEPT_BYTES) return;
            size[0] -= size(job);
            jobs.remove(job.id);
        });
    }

    private static long size(Job job) {
        Answer done = job.answer;
        return job.asked.length + (done == null ? 0L : done.body().length);
    }

    /** Someone else's work is reported as unknown. */
    private Job mine(UUID id) {
        Job job = jobs.get(id);
        if (job == null || !job.owner.equals(currentUser.requireCurrentUser().getId())) throw ApiException.notFound("Không tìm thấy công việc này.");
        return job;
    }

    private ObjectNode describe(Job job) {
        ObjectNode state = json.createObjectNode();
        state.put("id", job.id.toString());
        state.put("kind", job.kind);
        state.put("startedAt", job.startedAt.toString());
        state.set("asked", tree(job.asked));
        Answer done = job.answer;
        if (done == null) return state.put("status", "RUNNING");
        state.put("status", done.status() < 400 ? "DONE" : "FAILED");
        state.put("httpStatus", done.status());
        state.set("answer", tree(done.body()));
        return state;
    }

    private byte[] bytes(Object value) {
        try { return json.writeValueAsBytes(value); }
        catch (IOException unwritable) { throw new IllegalStateException("Cannot keep the work of a job", unwritable); }
    }

    private JsonNode tree(byte[] kept) {
        try { return json.readTree(kept); }
        catch (IOException unreadable) { throw new IllegalStateException("Cannot read the work of a job", unreadable); }
    }
}
