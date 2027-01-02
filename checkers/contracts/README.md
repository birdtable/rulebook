# contracts

Checks on a program's committed contract. Everything is read from tracked files: API and event schemas as JSON
(JSON Schema, or an OpenAPI document), a file that says `owned` or `independent`, and the pins of examples taken
from other programs. YAML is not read: a contract kept as YAML is not judged.

| entry | rule | what turns it red |
|---|---|---|
| `event-envelope` | service.events.4 | a payload schema that lacks or does not require `schema_version`, `event_id` or `actor` (option `fields` adds) |
| `event-one-definition` | service.events.1 | two schema files with one event title |
| `place-words` | service.contract.19 | a field name with a listed place word, or ending in `phrase` or `text` (options `words`, `suffixes` add) |
| `unit-names` | service.contract.20 | a numeric key that ends in no listed unit and is no count, id or version (option `units` adds) |
| `contract-break` | service.contract.1, service.contract.2 | a removed operation, field or file, or a changed type, against the merge base |
| `event-break` | service.evolution.2 | the same over the event schemas |
| `example-pins` | service.contract.15 | a pin that names no full commit, or whose example folder is empty |
| `route-callers` | daemon.access.1 | an operation with neither `security` nor `x-callers` naming somebody |
| `supply-bumps-4` | supply.bumps.4 | a released version new against the merge base that raises the major and has no line under the heading for consumers (option `heading`, else `What consumers change`) |

With `owned` readers a break passes when `x-contract-number` rises: of the contract for the API, of the schema's
own file for an event. A `deprecated` mark excuses nothing there. With `owned` readers a whole event family, one
file, may go: no old version is kept. A file that moves is the same family where its `title` is the same.
With `independent` readers only what was marked `deprecated` at the merge base may go.

`bindings/<rule id>/misses` in each `binding.json` says what a check does not see.

## Places

| place | what it names |
|---|---|
| `changelog` | the changelog of the releases |
| `event-schemas` | the schema files of the event payloads |
| `answer-schemas` | the API contract and the schema files of its answers |
| `contract-readers` | the one file that says `owned` or `independent` |
| `consumer-pins` | the pins: `{"provider", "commit", "examples"}` |

## Test

    node --test checkers/contracts/test/check.test.mjs
