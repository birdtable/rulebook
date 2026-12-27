# Stores and state

Type: guide. Status: current. As of 2026-12-23.

Data outlives the code that wrote it, so we are careful about who touches it and how.

Entry code calls typed functions of one store package and does not reach the engine itself, and a service keeps to its own tables. That keeps conditions, retries and error mapping in one place, and lets a table change without breaking an unknown reader.

Files get the same care as databases. State and config are replaced whole by an atomic write, journals tolerate a torn last line, secrets are born with tight permissions, and paths from outside are not trusted. Stored data and files carry versions, so old and new builds know what they are looking at.

For consistency, the intent is recorded before the effect, concurrent changes are detected rather than silently overwritten, and messages are not sent from inside a transaction. A store that cannot be rebuilt earns a backup that has actually been restored.
