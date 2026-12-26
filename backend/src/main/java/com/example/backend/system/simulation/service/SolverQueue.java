package com.example.backend.system.simulation.service;

import com.example.backend.exception.ApiException;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.ConcurrentMap;
import java.util.concurrent.Semaphore;
import java.util.concurrent.TimeUnit;
import java.util.function.Supplier;

/**
 * Slider solves take turns, one for each processor, in the order they came. A class moving sliders at once used to be
 * solved all together, each run slowing every other one and holding its memory until the last was done.
 *
 * <p>A page asks again on every move of a slider and no longer wants the earlier answer, so an earlier question of the
 * same person about the same simulation that is still waiting is dropped when its turn comes.
 */
final class SolverQueue {
    private static final int WAIT_SECONDS = 25;
    private final Semaphore turns;
    private final ConcurrentMap<String, Object> newest = new ConcurrentHashMap<>();

    SolverQueue(int atOnce) { turns = new Semaphore(Math.max(1, atOnce), true); }

    /** {@code asker} names the person and the simulation; null when the question replaces none. */
    <T> T solve(String asker, Supplier<T> work) {
        Object ticket = new Object();
        if (asker != null) newest.put(asker, ticket);
        boolean admitted = false;
        try {
            admitted = turns.tryAcquire(WAIT_SECONDS, TimeUnit.SECONDS);
            if (!admitted) throw ApiException.unavailable("Máy chủ đang tính cho nhiều người cùng lúc. Vui lòng thử lại sau ít giây.");
            if (asker != null && newest.get(asker) != ticket) throw ApiException.conflict("Đã có giá trị mới hơn đang được tính.");
            return work.get();
        } catch (InterruptedException stopped) {
            Thread.currentThread().interrupt();
            throw ApiException.unavailable("Máy chủ đang khởi động lại. Vui lòng thử lại.");
        } finally {
            if (admitted) turns.release();
            if (asker != null) newest.remove(asker, ticket);
        }
    }
}
