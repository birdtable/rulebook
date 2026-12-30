SET lock_timeout = '2s';
SET statement_timeout = '30s';
ALTER TABLE orders RENAME COLUMN note TO remark;
