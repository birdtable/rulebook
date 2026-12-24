# Services

Type: guide. Status: current. As of 2026-12-23.

A service has readers it cannot see. Most of this part is about keeping promises to them.

The contract is generated from the code and compared in the gate, including with the main branch, so a break cannot slip in by editing a file. How we change it depends on the readers. When we own them all, we change them together and keep nothing old. When they are independent, we deprecate and give them time. Answers carry meaning rather than layout, and a provider does not know who consumes it.

Events are contracts too: defined once by their emitter and validated before they leave the transaction. Delivery can repeat, so consumers are built to make a second arrival harmless, and one bad message does not sink its batch.

Every route declares who may call it, and nothing is open to guests. Identity comes from a trusted source and not from the request body, while each service decides what a role may do. Accounts and tokens belong to the identity owner alone, so that sensitive code exists once.

Outbound calls go through a shared client with timeouts, careful retries and loud failure, because a quiet default hides an outage. For the same reason errors are not swallowed. Error codes are a closed list for programs, logs are structured and redacted, and liveness stays separate from readiness so that a failing dependency is not mistaken for a dead process.

Tests may run against a real database cloned from a template, and a release may prove the services together by checking the state they hold.
