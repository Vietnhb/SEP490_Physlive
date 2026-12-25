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
