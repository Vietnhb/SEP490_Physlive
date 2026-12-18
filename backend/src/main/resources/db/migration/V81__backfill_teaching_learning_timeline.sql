-- Seed the timeline from durable historical facts so existing demo classes are not empty after deployment.
INSERT INTO student_action_logs (id, created_at, updated_at, occurred_at, student_id,
    assignment_id, action, payload, actor_id, actor_name)
SELECT gen_random_uuid(), a.assigned_at, a.assigned_at, a.assigned_at, NULL,
    a.id, 'ASSIGNMENT_ASSIGNED', jsonb_build_object('recipients', recipients.total),
    a.teacher_id, teacher.full_name
FROM assignments a
JOIN users teacher ON teacher.id = a.teacher_id
LEFT JOIN LATERAL (
    SELECT count(*) AS total FROM assignment_students ast WHERE ast.assignment_id = a.id
) recipients ON true
WHERE NOT EXISTS (
    SELECT 1 FROM student_action_logs log
    WHERE log.assignment_id = a.id AND log.action = 'ASSIGNMENT_ASSIGNED'
);

INSERT INTO student_action_logs (id, created_at, updated_at, occurred_at, student_id,
    assignment_id, action, payload, actor_id, actor_name)
SELECT gen_random_uuid(), s.completed_at, s.completed_at, s.completed_at, s.student_id,
    s.assignment_id, 'ASSIGNMENT_SUBMITTED', '{}'::jsonb, s.student_id, student.full_name
FROM assignment_submissions s
JOIN users student ON student.id = s.student_id
WHERE s.completed_at IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM student_action_logs log
    WHERE log.assignment_id = s.assignment_id AND log.student_id = s.student_id
      AND log.action = 'ASSIGNMENT_SUBMITTED'
);

INSERT INTO student_action_logs (id, created_at, updated_at, occurred_at, student_id,
    assignment_id, action, payload, actor_id, actor_name)
SELECT gen_random_uuid(), s.graded_at, s.graded_at, s.graded_at, s.student_id,
    s.assignment_id, 'GRADED', jsonb_build_object('score', s.score, 'maxScore', s.max_score),
    s.graded_by, COALESCE(grader.full_name, 'Hệ thống')
FROM assignment_submissions s
LEFT JOIN users grader ON grader.id = s.graded_by
WHERE s.graded_at IS NOT NULL AND s.grading_status <> 'MISSED_DEADLINE' AND NOT EXISTS (
    SELECT 1 FROM student_action_logs log
    WHERE log.assignment_id = s.assignment_id AND log.student_id = s.student_id
      AND log.action = 'GRADED'
);

INSERT INTO student_action_logs (id, created_at, updated_at, occurred_at, student_id,
    assignment_id, action, payload, actor_name)
SELECT gen_random_uuid(), s.graded_at, s.graded_at, s.graded_at, s.student_id,
    s.assignment_id, 'MISSED_DEADLINE', jsonb_build_object('score', 0, 'maxScore', s.max_score), 'Hệ thống'
FROM assignment_submissions s
WHERE s.grading_status = 'MISSED_DEADLINE' AND s.graded_at IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM student_action_logs log
    WHERE log.assignment_id = s.assignment_id AND log.student_id = s.student_id
      AND log.action = 'MISSED_DEADLINE' AND log.occurred_at = s.graded_at
);
