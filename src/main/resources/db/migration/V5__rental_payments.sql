BEGIN;

CREATE TABLE rental_payments (
    id UUID PRIMARY KEY,
    company_id UUID NOT NULL REFERENCES companies(id),
    reservation_id UUID NOT NULL REFERENCES reservations(id),
    entry_type VARCHAR(20) NOT NULL CHECK (entry_type IN ('PAYMENT', 'PAYMENT_REFUND', 'DEPOSIT', 'DEPOSIT_REFUND')),
    method VARCHAR(20) NOT NULL CHECK (method IN ('CASH', 'CARD', 'TRANSFER', 'OTHER')),
    amount NUMERIC(14,2) NOT NULL CHECK (amount > 0),
    note VARCHAR(1000),
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX idx_rental_payments_reservation ON rental_payments(company_id, reservation_id, created_at);

COMMIT;
