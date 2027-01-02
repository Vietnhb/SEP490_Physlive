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

CREATE TABLE IF NOT EXISTS reviewer_sandbox_simulations (
    id UUID NOT NULL,
    user_id INTEGER NOT NULL,
    schema_id VARCHAR(128) NOT NULL,
    schema_version VARCHAR(64) NOT NULL,
    topic_name VARCHAR(255),
    title VARCHAR(255) NOT NULL,
    description TEXT NOT NULL,
    validation_status VARCHAR(32),
    tokens_used BIGINT NOT NULL DEFAULT 0,
    payload JSONB NOT NULL,
    created_at TIMESTAMPTZ NOT NULL,
    updated_at TIMESTAMPTZ NOT NULL,
    PRIMARY KEY (id),
    CONSTRAINT fk_reviewer_sandbox_simulations_user FOREIGN KEY (user_id) REFERENCES users(id)
);

CREATE INDEX IF NOT EXISTS idx_reviewer_sandbox_simulations_user_created
    ON reviewer_sandbox_simulations (user_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_reviewer_sandbox_simulations_schema_created
    ON reviewer_sandbox_simulations (schema_id, created_at DESC);

ALTER TABLE system_ai_usage_audits
    ADD COLUMN IF NOT EXISTS provider VARCHAR(64),
    ADD COLUMN IF NOT EXISTS model_name VARCHAR(255);

CREATE INDEX IF NOT EXISTS idx_system_ai_usage_audits_provider_month
    ON system_ai_usage_audits (provider, usage_month);

