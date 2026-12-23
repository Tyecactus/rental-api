BEGIN;

ALTER TABLE reservations DROP CONSTRAINT reservations_status_check;
ALTER TABLE reservations ADD CONSTRAINT reservations_status_check
    CHECK (status IN ('CONFIRMED', 'CANCELLED', 'IN_PROGRESS', 'COMPLETED'));

ALTER TABLE reservations
    ADD COLUMN picked_up_at TIMESTAMPTZ,
    ADD COLUMN pickup_mileage NUMERIC(12,2) CHECK (pickup_mileage >= 0),
    ADD COLUMN pickup_fuel_percent INTEGER CHECK (pickup_fuel_percent BETWEEN 0 AND 100),
    ADD COLUMN pickup_notes VARCHAR(1000),
    ADD COLUMN returned_at TIMESTAMPTZ,
    ADD COLUMN return_mileage NUMERIC(12,2) CHECK (return_mileage >= pickup_mileage),
    ADD COLUMN return_fuel_percent INTEGER CHECK (return_fuel_percent BETWEEN 0 AND 100),
    ADD COLUMN return_notes VARCHAR(1000);

CREATE UNIQUE INDEX idx_reservations_one_open_rental
    ON reservations(vehicle_id) WHERE status = 'IN_PROGRESS';

COMMIT;
