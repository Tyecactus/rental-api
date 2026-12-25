BEGIN;
ALTER TABLE company_change_requests
    ADD COLUMN category VARCHAR(20) NOT NULL DEFAULT 'SUGGESTION'
    CHECK (category IN ('BUG','SUGGESTION','FEATURE'));
ALTER TABLE company_change_requests DROP CONSTRAINT company_change_requests_status_check;
ALTER TABLE company_change_requests ADD CONSTRAINT company_change_requests_status_check
    CHECK (status IN ('REQUESTED','IN_REVIEW','QUOTED','APPROVED','DECLINED','COMPLETED'));
COMMIT;
