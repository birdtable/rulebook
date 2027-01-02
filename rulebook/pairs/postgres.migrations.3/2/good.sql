SET lock_timeout = '2s';
SET statement_timeout = '30s';
CREATE VIEW purchases AS SELECT id, note FROM orders;
