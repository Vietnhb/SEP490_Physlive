CREATE TABLE IF NOT EXISTS system_ai_usage_audits (
    id UUID NOT NULL,
    user_id INTEGER NOT NULL,
    usage_month DATE NOT NULL,
    tokens BIGINT NOT NULL,
    operation VARCHAR(64) NOT NULL,
    schema_id VARCHAR(128),
    schema_version VARCHAR(64),
    recorded_at TIMESTAMPTZ NOT NULL,
    created_at TIMESTAMPTZ NOT NULL,
    updated_at TIMESTAMPTZ NOT NULL,
    PRIMARY KEY (id),
    CONSTRAINT fk_system_ai_usage_audits_user FOREIGN KEY (user_id) REFERENCES users(id)
);

CREATE INDEX IF NOT EXISTS idx_system_ai_usage_audits_month_recorded
    ON system_ai_usage_audits (usage_month, recorded_at DESC);

CREATE INDEX IF NOT EXISTS idx_system_ai_usage_audits_user_month
    ON system_ai_usage_audits (user_id, usage_month);
