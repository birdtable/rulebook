# DynamoDB

Type: guide. Status: current. As of 2026-12-23.

A DynamoDB model is designed from its access patterns and is hard to make generic afterwards. So each table keeps a written list of them, and a new query starts there rather than being discovered later as a scan or a filter that reads far more than it returns.

The store layer is the one place that talks to the database. Keys come from a shared builder and aggregate writes from a shared, versioned toolkit, because hand-built keys and scattered conditions drift apart.

Races are settled by the database: conditions travel in the same call as the write. Expiry is checked on read, since the engine deletes expired items only eventually. Deletes are confined to listed actions and audit tables only grow.

Changing what a table holds is preferably additive. When it is not, it is a planned migration that can stop, resume and run again.
