# tests.flakes.2

## Built in
No. Vitest and Playwright skip with no expiry. Uses the reader of gates.exemptions.4. gragas writes no quarantine file: the form is mine.

2 parts, so 2 bindings, each with its own entry and pair (pairs/<n> here is pairs/tests.flakes.2/<n>).

## 1. quarantine-fields
Job: Require each quarantined test to have a ticket, an owner, its entry day and an expiry. Print the count and the oldest age.
Reads: tests/quarantine.json and the test files it names.
Message: `<test>: a quarantined test needs a ticket, an owner, since and expires`
Bad pair: no ticket (one tree).
Misses: A flaky result nobody lists; a skip outside the list (the skip rule's job); the proof-debt credit.

## 2. quarantine-expired
Job: Compare each expiry with the run's date. Fail a test whose quarantine has ended.
Reads: tests/quarantine.json, the run's date (pair: 2026-12-23).
Message: `<test>: quarantine ended on <date>: fix the test or delete it`
Bad pair: expiry is past (one tree).
Misses: An expiry moved further out again and again.
