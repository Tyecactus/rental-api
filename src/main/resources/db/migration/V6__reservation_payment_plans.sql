BEGIN;
ALTER TABLE reservations ADD COLUMN payment_plan VARCHAR(20)
    CHECK (payment_plan IN ('WITH_DEPOSIT', 'PAY_ON_PICKUP', 'PAY_IN_FULL'));
ALTER TABLE rental_payments DROP CONSTRAINT rental_payments_entry_type_check;
ALTER TABLE rental_payments ADD CONSTRAINT rental_payments_entry_type_check
    CHECK (entry_type IN ('PAYMENT', 'BOOKING_DEPOSIT', 'PAYMENT_REFUND', 'DEPOSIT', 'DEPOSIT_REFUND'));
COMMIT;
