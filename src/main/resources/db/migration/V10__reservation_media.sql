BEGIN;
CREATE TABLE reservation_media (
    id UUID PRIMARY KEY,
    company_id UUID NOT NULL REFERENCES companies(id),
    reservation_id UUID NOT NULL REFERENCES reservations(id) ON DELETE CASCADE,
    handover_kind VARCHAR(10) NOT NULL CHECK (handover_kind IN ('PICKUP','RETURN')),
    file_name VARCHAR(180) NOT NULL,
    content_type VARCHAR(40) NOT NULL,
    file_size INTEGER NOT NULL CHECK (file_size > 0 AND file_size <= 26214400),
    content BYTEA NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX idx_reservation_media_handover ON reservation_media(company_id, reservation_id, handover_kind, created_at);
COMMIT;
