# PostgreSQL

Type: guide. Status: current. As of 2026-12-23.

We let the database and the build catch what review would miss.

The store layer owns the client, through one shared pool and one transaction helper with bounded retries. Connection counts are worked out ahead, because a service that scales out can exhaust the cluster.

One data model is the source of query types and schema shapes, so a renamed column fails the build instead of a request. Invariants such as uniqueness live in the schema, where concurrent requests cannot slip past them, and tables that record facts refuse changes.

Migrations are an append-only history that moves forward. Old and new code run side by side during a deploy, so a change expands first and contracts later, with a date for the cleanup. Lock lints and timeouts are there because a migration waiting on a lock can stall everything queued behind it. In place of down scripts, which give false comfort, destructive steps get a written plan.

Tests run on the engine version production runs, since behaviour differs between versions.
