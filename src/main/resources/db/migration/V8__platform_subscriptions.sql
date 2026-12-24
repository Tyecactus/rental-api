BEGIN;
CREATE TABLE platform_plans (
    code VARCHAR(30) PRIMARY KEY,
    name VARCHAR(80) NOT NULL,
    monthly_amount NUMERIC(12,2) NOT NULL CHECK (monthly_amount > 0),
    suggested_vehicles INTEGER NOT NULL CHECK (suggested_vehicles > 0)
);
INSERT INTO platform_plans (code, name, monthly_amount, suggested_vehicles) VALUES
    ('INICIAL', 'Inicial', 2900, 15), ('CRECIMIENTO', 'Crecimiento', 5900, 50);

CREATE TABLE company_subscriptions (
    company_id UUID PRIMARY KEY REFERENCES companies(id),
    plan_code VARCHAR(30) NOT NULL REFERENCES platform_plans(code),
    monthly_amount NUMERIC(12,2) NOT NULL CHECK (monthly_amount > 0),
    status VARCHAR(20) NOT NULL CHECK (status IN ('TRIAL','ACTIVE','PAUSED','CANCELLED')),
    paid_through DATE NOT NULL,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE subscription_payments (
    id UUID PRIMARY KEY,
    company_id UUID NOT NULL REFERENCES company_subscriptions(company_id),
    amount NUMERIC(12,2) NOT NULL CHECK (amount > 0),
    paid_on DATE NOT NULL,
    covers_through DATE NOT NULL,
    method VARCHAR(20) NOT NULL CHECK (method IN ('CASH','TRANSFER','CARD','OTHER')),
    note VARCHAR(1000),
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX idx_subscription_payments_company_date ON subscription_payments(company_id, paid_on);
COMMIT;
