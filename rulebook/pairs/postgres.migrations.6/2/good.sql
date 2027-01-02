BEGIN;
SET lock_timeout = '1s';
SET statement_timeout = '5s';
ALTER TABLE parcels ADD CONSTRAINT parcels_weight_positive CHECK (weight_grams > 0) NOT VALID;
COMMIT;
