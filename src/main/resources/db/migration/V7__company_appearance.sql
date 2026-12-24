BEGIN;
ALTER TABLE companies ADD COLUMN brand_color VARCHAR(7) NOT NULL DEFAULT '#117b70'
    CHECK (brand_color ~ '^#[0-9a-fA-F]{6}$');
COMMIT;
