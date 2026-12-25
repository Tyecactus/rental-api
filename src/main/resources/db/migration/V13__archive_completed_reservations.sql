BEGIN;
ALTER TABLE reservations ADD COLUMN archived_at TIMESTAMPTZ;
CREATE INDEX idx_reservations_visible_company ON reservations(company_id, starts_at) WHERE archived_at IS NULL;
COMMIT;
