-- Assignment creation and timeline recording used separate transactions. The audit transaction could not see the
-- uncommitted assignment row, so the assignment was created successfully without its ASSIGNMENT_ASSIGNED event.
-- Repair every missing event; the application now records new ones only after the assignment transaction commits.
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
