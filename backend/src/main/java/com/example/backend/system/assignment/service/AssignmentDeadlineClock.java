package com.example.backend.system.assignment.service;

import java.time.Duration;
import java.time.Instant;
import lombok.RequiredArgsConstructor;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;

/**
 * When to settle strict deadlines: as the next one passes, and every few minutes for whatever was edited meanwhile.
 * In between the database is left alone; pages work out a missed deadline by themselves, so nobody waits for this.
 */
@Component
@RequiredArgsConstructor
public class AssignmentDeadlineClock {
    private static final Duration AT_LEAST_EVERY = Duration.ofMinutes(5);
    private final AssignmentDeadlineSettlement settlement;
    private Instant next = Instant.MIN;

    @Scheduled(fixedDelay = 30_000)
    public void tick() {
        Instant now = Instant.now();
        if (now.isBefore(next)) return;
        settlement.settle();
        Instant sweep = now.plus(AT_LEAST_EVERY);
        next = settlement.nextDeadline(now).filter(due -> due.isBefore(sweep)).orElse(sweep);
    }
}
