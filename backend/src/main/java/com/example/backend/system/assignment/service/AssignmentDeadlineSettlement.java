package com.example.backend.system.assignment.service;

import lombok.RequiredArgsConstructor;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/** Persist deadline zeros without pretending the student handed in work. Idempotent across servers/restarts. */
@Service
@RequiredArgsConstructor
public class AssignmentDeadlineSettlement {
    private final JdbcTemplate jdbc;
    private org.springframework.context.ApplicationEventPublisher events;

    @org.springframework.beans.factory.annotation.Autowired(required = false)
    void setEvents(org.springframework.context.ApplicationEventPublisher events) {
        this.events = events;
    }

    @Scheduled(fixedDelay = 30_000)
    @Transactional
    public void settle() {
        int missed = jdbc.update("""
            INSERT INTO assignment_submissions (id, created_at, updated_at, assignment_id, student_id, predictions,
                submitted_at, score, max_score, feedback, grading_status, graded_at, retry_allowed)
            SELECT gen_random_uuid(), now(), now(), a.id, recipient.student_id, '{}'::jsonb,
                a.due_at, 0, a.max_score, ?, 'MISSED_DEADLINE', a.due_at, false
            FROM assignments a JOIN assignment_students recipient ON recipient.assignment_id = a.id
            WHERE a.allow_late_submission = false AND a.due_at <= now()
            ON CONFLICT (assignment_id, student_id) DO NOTHING
            """, AssignmentDeadlinePolicy.FEEDBACK);
        missed += jdbc.update("""
            UPDATE assignment_submissions s SET score = 0, max_score = a.max_score,
                feedback = ?, grading_status = 'MISSED_DEADLINE', graded_at = a.due_at, retry_allowed = false, updated_at = now()
            FROM assignments a WHERE s.assignment_id = a.id AND a.allow_late_submission = false AND a.due_at <= now()
                AND s.completed_at IS NULL AND s.grading_status <> 'MISSED_DEADLINE'
            """, AssignmentDeadlinePolicy.FEEDBACK);
        jdbc.update("""
            INSERT INTO student_action_logs (id, created_at, updated_at, occurred_at, student_id,
                assignment_id, action, payload, actor_name)
            SELECT gen_random_uuid(), now(), now(), a.due_at, s.student_id, a.id, 'MISSED_DEADLINE',
                jsonb_build_object('score', 0, 'maxScore', a.max_score), 'Hệ thống'
            FROM assignment_submissions s JOIN assignments a ON a.id = s.assignment_id
            WHERE s.grading_status = 'MISSED_DEADLINE' AND s.completed_at IS NULL
              AND NOT EXISTS (
                SELECT 1 FROM student_action_logs log
                WHERE log.assignment_id = a.id AND log.student_id = s.student_id
                  AND log.action = 'MISSED_DEADLINE' AND log.occurred_at = a.due_at
              )
            """);
        // no request caused this, so the open pages of the class hear about the new zeros from here
        if (missed > 0 && events != null)
            events.publishEvent(new com.example.backend.system.realtime.dto.RealtimeEvent.Change("/api/assignments/deadline", null));
    }
}
