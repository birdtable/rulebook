SET lock_timeout = '1s';
SET statement_timeout = '5s';
ALTER TABLE parcels ADD COLUMN IF NOT EXISTS weight_grams bigint;
