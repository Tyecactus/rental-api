BEGIN;
CREATE TABLE company_change_requests (
    id UUID PRIMARY KEY,
    company_id UUID NOT NULL REFERENCES companies(id),
    title VARCHAR(120) NOT NULL,
    description VARCHAR(2000) NOT NULL,
    status VARCHAR(20) NOT NULL CHECK (status IN ('REQUESTED','QUOTED','APPROVED','DECLINED','COMPLETED')),
    quote_amount NUMERIC(12,2) CHECK (quote_amount >= 0),
    quote_notes VARCHAR(1000),
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX idx_change_requests_company ON company_change_requests(company_id, created_at DESC);
CREATE TABLE company_change_events (
    id UUID PRIMARY KEY,
    request_id UUID NOT NULL REFERENCES company_change_requests(id),
    status VARCHAR(20) NOT NULL,
    note VARCHAR(1000),
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX idx_change_events_request ON company_change_events(request_id, created_at);
COMMIT;
