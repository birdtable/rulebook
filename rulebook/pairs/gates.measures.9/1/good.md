# Is the import queue healthy?

What we need to know: how many of the files that arrived were imported.

- Healthy: imported equals arrived.
- Failing: imported is lower than arrived.

The queue's error count is not used: it reads 0 when the import works and 0 when the import never starts.

This week 412 files arrived and 412 were imported, so the old job can go.
