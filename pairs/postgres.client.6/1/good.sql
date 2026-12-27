-- run by the shared compare-and-set helper: no row back and the order exists means a conflict
UPDATE orders SET status = $2, revision = revision + 1
WHERE id = $1 AND revision = $3
RETURNING revision;
