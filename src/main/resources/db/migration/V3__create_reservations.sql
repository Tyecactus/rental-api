CREATE TABLE IF NOT EXISTS reservations (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    company_id UUID NOT NULL REFERENCES companies(id),
    customer_id UUID NOT NULL REFERENCES customers(id),
    vehicle_id UUID NOT NULL REFERENCES vehicles(id),
    starts_at TIMESTAMPTZ NOT NULL,
    ends_at TIMESTAMPTZ NOT NULL,
    daily_rate NUMERIC(12,2) NOT NULL,
    rental_days INTEGER NOT NULL,
    total_amount NUMERIC(14,2) NOT NULL,
    currency CHAR(3) NOT NULL,
    status VARCHAR(20) NOT NULL DEFAULT 'CONFIRMED'
        CHECK (status IN ('CONFIRMED', 'CANCELLED')),
    note VARCHAR(1000),
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT chk_reservation_period CHECK (ends_at > starts_at),
    CONSTRAINT chk_reservation_amounts CHECK (daily_rate > 0 AND rental_days > 0 AND total_amount > 0)
);

CREATE INDEX IF NOT EXISTS idx_reservations_company_start
    ON reservations(company_id, starts_at);
CREATE INDEX IF NOT EXISTS idx_reservations_vehicle_period
    ON reservations(vehicle_id, starts_at, ends_at)
    WHERE status = 'CONFIRMED';
