-- A library item can be shared with its school and offered to the community at the same time. The community side
-- keeps visibility and the moderation_* columns (reviewed by PhysLive reviewers); the school side gets its own flag
-- and review columns (reviewed by the school's physics department head).
ALTER TABLE library_items
    ADD COLUMN school_shared boolean NOT NULL DEFAULT false,
    ADD COLUMN school_moderation_status varchar(16),
    ADD COLUMN school_moderation_comment text,
    ADD COLUMN school_moderated_at timestamptz,
    ADD COLUMN school_moderated_by integer REFERENCES users(id);

ALTER TABLE library_items ADD CONSTRAINT library_items_school_moderation_status_check
    CHECK (school_moderation_status IN ('APPROVED', 'PENDING', 'REJECTED', 'REMOVED'));

-- Existing school shares move to the school columns; their community side becomes personal.
UPDATE library_items
SET school_shared = true,
    school_moderation_status = CASE WHEN moderation_status = 'FEATURED' THEN 'APPROVED' ELSE moderation_status END,
    school_moderation_comment = moderation_comment,
    school_moderated_at = moderated_at,
    school_moderated_by = moderated_by,
    visibility = 'PERSONAL',
    moderation_status = 'APPROVED',
    moderation_comment = NULL,
    moderated_at = NULL,
    moderated_by = NULL,
    assigned_to_id = NULL
WHERE visibility = 'SHARED';

-- Which review a decision belongs to.
ALTER TABLE library_moderation_audits ADD COLUMN scope varchar(16) NOT NULL DEFAULT 'COMMUNITY'
    CHECK (scope IN ('COMMUNITY', 'SCHOOL'));

CREATE INDEX idx_library_items_school_review ON library_items (school_moderation_status) WHERE school_shared;
