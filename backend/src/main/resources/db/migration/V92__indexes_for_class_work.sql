-- Each page of a class or a student starts from these; without them every school's rows are read.
CREATE INDEX IF NOT EXISTS idx_assignments_class_assigned ON assignments (school_class_id, assigned_at DESC);
CREATE INDEX IF NOT EXISTS idx_class_enrollments_student ON class_enrollments (student_id);
CREATE INDEX IF NOT EXISTS idx_school_classes_school ON school_classes (school_id);
