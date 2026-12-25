CREATE TABLE IF NOT EXISTS reviewer_ai_settings (
    id UUID NOT NULL,
    user_id INTEGER NOT NULL,
    provider VARCHAR(32) NOT NULL DEFAULT 'gemini',
    base_url VARCHAR(512) NOT NULL,
    api_key TEXT NOT NULL,
    text_model VARCHAR(255) NOT NULL,
    visual_model VARCHAR(255) NOT NULL,
    created_at TIMESTAMPTZ NOT NULL,
    updated_at TIMESTAMPTZ NOT NULL,
    PRIMARY KEY (id),
    CONSTRAINT uk_reviewer_ai_settings_user UNIQUE (user_id),
    CONSTRAINT fk_reviewer_ai_settings_user FOREIGN KEY (user_id) REFERENCES users(id)
);
