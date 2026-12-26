CREATE TABLE commercial_requests (
    id UUID PRIMARY KEY,
    company_name VARCHAR(150) NOT NULL CHECK (length(trim(company_name)) > 0),
    contact_name VARCHAR(150) NOT NULL CHECK (length(trim(contact_name)) > 0),
    phone VARCHAR(30) NOT NULL CHECK (length(trim(phone)) > 0),
    email VARCHAR(255) NOT NULL CHECK (length(trim(email)) > 0),
    plan_code VARCHAR(30) REFERENCES platform_plans(code),
    status VARCHAR(25) NOT NULL DEFAULT 'REQUESTED'
        CHECK (status IN ('REQUESTED','CONTACTED','AWAITING_PAYMENT','PAYMENT_CONFIRMED','ACTIVE','PAUSED')),
    amount_received NUMERIC(12,2) CHECK (amount_received > 0),
    paid_on DATE,
    paid_through DATE,
    note VARCHAR(1000),
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CHECK (paid_through IS NULL OR paid_on IS NULL OR paid_through >= paid_on)
);
CREATE INDEX commercial_requests_status_created_idx ON commercial_requests(status, created_at DESC);
CREATE TABLE commercial_request_events (
    id UUID PRIMARY KEY,
    request_id UUID NOT NULL REFERENCES commercial_requests(id),
    status VARCHAR(25) NOT NULL
        CHECK (status IN ('REQUESTED','CONTACTED','AWAITING_PAYMENT','PAYMENT_CONFIRMED','ACTIVE','PAUSED')),
    note VARCHAR(1000),
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX commercial_request_events_request_idx ON commercial_request_events(request_id, created_at);
