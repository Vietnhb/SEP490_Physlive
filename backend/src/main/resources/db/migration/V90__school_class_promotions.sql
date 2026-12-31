CREATE TABLE class_promotions (
    id UUID PRIMARY KEY,
    source_class_id UUID NOT NULL UNIQUE REFERENCES school_classes(id),
    target_class_id UUID NOT NULL REFERENCES school_classes(id),
    promoted_by INTEGER NOT NULL REFERENCES users(id),
    promoted_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    CHECK (source_class_id <> target_class_id)
);
CREATE INDEX idx_class_promotions_target ON class_promotions(target_class_id);

CREATE TABLE class_promotion_students (
    promotion_id UUID NOT NULL REFERENCES class_promotions(id),
    student_id INTEGER NOT NULL REFERENCES users(id),
    status VARCHAR(20) NOT NULL CHECK (status IN ('PROMOTED','RETAINED','TRANSFERRED','UNPLACED','ADDED')),
    PRIMARY KEY (promotion_id, student_id)
);
