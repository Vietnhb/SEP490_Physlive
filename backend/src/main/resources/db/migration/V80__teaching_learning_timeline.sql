-- A class-wide event may have no affected student; teacher/system events retain their actor snapshot.
ALTER TABLE student_action_logs ALTER COLUMN student_id DROP NOT NULL;
ALTER TABLE student_action_logs ADD COLUMN IF NOT EXISTS actor_id integer;
ALTER TABLE student_action_logs ADD COLUMN IF NOT EXISTS actor_name varchar(255);

DO $$ BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'fk_student_action_logs_actor') THEN
        ALTER TABLE student_action_logs ADD CONSTRAINT fk_student_action_logs_actor
            FOREIGN KEY (actor_id) REFERENCES users(id) ON DELETE SET NULL;
    END IF;
END $$;

CREATE INDEX IF NOT EXISTS idx_student_action_logs_assignment_occurred
    ON student_action_logs (assignment_id, occurred_at DESC);
