BEGIN;
SET lock_timeout = '1s';
SET statement_timeout = '5s';
ALTER TABLE parcels ADD CONSTRAINT parcels_depot_fk FOREIGN KEY (depot_id) REFERENCES depots (id) NOT VALID;
COMMIT;
