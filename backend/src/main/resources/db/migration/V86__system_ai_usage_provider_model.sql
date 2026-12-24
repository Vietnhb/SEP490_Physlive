ALTER TABLE system_ai_usage_audits
    ADD COLUMN IF NOT EXISTS provider VARCHAR(64),
    ADD COLUMN IF NOT EXISTS model_name VARCHAR(255);

CREATE INDEX IF NOT EXISTS idx_system_ai_usage_audits_provider_month
    ON system_ai_usage_audits (provider, usage_month);
