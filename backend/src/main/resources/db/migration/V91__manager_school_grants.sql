-- The initial grant is independent of VNPay payments and survives later renewals.
CREATE TABLE school_initial_grants (
    school_id UUID PRIMARY KEY REFERENCES schools(id),
    granted_by INTEGER NOT NULL REFERENCES users(id),
    granted_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    plan_code VARCHAR(40) NOT NULL,
    license_start DATE NOT NULL,
    license_end DATE NOT NULL CHECK (license_end >= license_start),
    annual_price_vnd BIGINT NOT NULL,
    student_quota INTEGER NOT NULL,
    monthly_token_quota INTEGER
);
