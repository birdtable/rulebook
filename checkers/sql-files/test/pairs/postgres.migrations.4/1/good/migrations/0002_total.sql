-- contract-by: 2020-01-31 column orders.total
-- readers: the api of the release before this one
ALTER TABLE orders ADD COLUMN total_minor bigint;
