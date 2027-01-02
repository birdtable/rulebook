# name-lists

A name or a list the project keeps, compared with its code. A release holds it, and
[rulebook-checks](../rulebook-checks/README.md) runs what a project's config names, but no rule binds it yet, so no
rule is enforced by it.

## write-list (arch.measures.7)

Each folder under `services` (place `services`, default `services`; a folder named `shared` is none) holds a
`writes.json` (option `write-list`):

    {"stores": ["orders"], "events": ["order.placed"], "flows": {"buy": ["shop", "till"]}}

Red: a service with no list; a table an `insert into`, `update ... set` or `delete from` names and the list
does not; a listed store or event family no code of the service names; a flow with a service that is not there.

It misses: a write made through a query builder or an ORM; an event family published and not listed, which no
scan can tell from any other word; a table name made at run time; `update t alias set`, `update only t set`,
`replace into` and `merge into`; that `public.orders` and `orders` are one table. Prose counts too: a comment
"delete from the cache" is read as a write of `the`.

## own-tables (store.seams.7)

Reads the same lists. Red: a table two services list; a statement of one service that names, after `from`, `join`,
`insert into`, `update ... set` or `delete from`, a table another service lists and it does not.

It misses: a table no list names; a read or write through a query builder or an ORM; a grant of access to
another service's table; a table name made at run time; `update t alias set`, `update only t set`, `replace into`
and `merge into`; a read of another service's `orders` written as `public.orders`.

## terminal-queries (cli.environment.3, the query half)

Red: a cursor position, device attributes, window size or colour query written in source outside the rendering
package (place `rendering`). Without that place it is not judged.

It misses: that a wait for the answer is bounded; a query a library makes; a sequence put together from parts.

## access-patterns (dynamodb.keys.2)

Red: an exported function of the key layer (place `key-layer`) with no line in the list (place
`access-patterns`, `[{"pattern": "...", "function": "..."}]`), and a line whose function is not there. One list
and one key layer a project: without them it is not judged.

It misses: a query built outside the key layer; a method of a class or an object; `export default function` and
`export { x }`; whether the key or index a line names answers its question in one request. Every exported Go
function needs a line, a constructor too.

## settings (cli.config.6)

Red: a row of the list (place `settings`, `[{"key" or "env", "default", "refused"}]`) that says no default or
what refuses it, has no row in the doc (place `settings-doc`, the name in the first cell) or is named by no code;
a variable the code reads by a written name and the list does not hold.

It misses: a key read and not listed; whether a named word is a read; the refusal itself, its spelling hint and
its pattern; a test for a switch's other value; a variable read through a name in a constant. A doc row counts
only with the name in backticks.

## multi-step (cli.commands.7)

Red: a command of the table (place `command-table`, `[{"command", "multiStep", "failure"}]`) that does not say
whether it takes several steps, or takes them and says none of `rolls-back`, `resumes`, `no-rollback`.

It misses: a command the table leaves out; whether the word is true; that a change made for a run is undone.

## record-header (cli.commands.24)

Red: a record type (option `records`) whose declaration does not name the header type (option `record-header`),
and a named type no code declares.

It misses: a record type the option leaves out; a type declared inside a Go `type (...)` group; what the header
holds; that an answer is built from the record. The header's name in a comment inside the declaration passes.

## field-lists (arch.ports.7, web.structure.11)

The project says where its lists are (place `field-lists`): files, or folders whose `.json` files are each one
consumer's list:

    {"schema": "api/openapi.json", "live": true, "reads": ["id", "lines.total"]}

A project with no shape over a boundary names no place.

A list has exactly one of two keys, a path from the root: `schema`, an OpenAPI file or a JSON Schema, or `golden`,
one answer as it is sent. What the file is is never guessed. **Name the answer by a fragment**
(`api/openapi.json#/components/schemas/Pay`, on `schema` only): only that schema is then read. Without one, the 2xx JSON
answers of an OpenAPI file count all together, which is weak: a field renamed in one route passes wherever another
route has the old name, and a name such as `id` or `total` is in many. A field of a nested object is written with dots (`lines.total`); a list's
members are passed through with no name of their own. A reference inside the file, `allOf`, nested objects, a
list's items and the shape of `additionalProperties` are followed.

Red: a read the provider does not give; an empty list, unless it says `"live": false`. A field the list does not
name passes.

Not judged: no place named, or one that holds no list; a list with neither key, both, or a fragment on a `golden`; a list whose provider is not tracked, is an address or is not JSON (YAML is not read);
and, field by field, one that lies behind a reference out of the file, `oneOf`, `anyOf`, `patternProperties`,
`if`, `then`, `else`, `dependentSchemas`, `dependencies`, `$dynamicRef`, `$recursiveRef`,
`additionalProperties` without a shape, a schema or golden that shows no members, or a 2xx JSON answer with no
schema beside others that have one. Also a fragment that leads nowhere, and references that lead back to
themselves on the way to an answer.

It misses: a field read and not listed; a consumer with no list, where another has one; without a fragment, which route's answer a
read comes from; a field's type. Both rules also fail a list that shrinks with no reason given, and count a field
the provider gives only sometimes (optional) as missing: neither is checked.

## contract-number (daemon.lifecycle.3, the number)

Red: a contract (place `contract`, a JSON file) with no integer `x-contract`.

It misses: a page that never compares the number, which another check holds; whether the number moves when the
contract does; a YAML contract, which is not judged.

## event-samples (daemon.notify.1)

Reads two JSON objects by event name, the types (place `outward-events`, `{"run.done": {"version": 1}}`) and the
example file (place `outward-event-examples`). Red: a type with no integer `version` or no sample (`null` is none); a sample of no type.

It misses: that the daemon sends what the sample shows; the sample's own content and version; a sender outside the
channel interface; an event the types leave out and no sample shows.

## role-mapping (service.authz.6)

Red: a role that maps a permission which is not defined, or whose `status` is not `active`. The file (place
`permissions`) is `{"definitions": {"pay.read": {"status": "active"}}, "roles": {"viewer": ["pay.read"]}}`.

Not judged, role by role: permissions that are not a list of names; and a file with no role or no definition.

It misses: a mapping built in code.

## event-catalogue (service.events.7, the families)

Reads the catalogue (place `event-catalogue`, `{"events": {"<family>": {...}}}`). Red: a family with no `owner`,
`personal_data` (true or false), `visibility` or `status`; a `visibility` that is not `public` or `internal`; a
`status` that is not `active` or `deprecated`; a `deprecated` one with no `sunset`. The rule says personal or
financial data: the one mark `personal_data` stands for both.

It misses: whether the mark is true; whether a `sunset` is a date or has passed; a YAML catalogue, which is not
judged.

## event-subscriptions (service.events.7, the subscriptions)

Reads the same catalogue and the subscriptions (place `subscriptions`, `[{"domain": "pay", "event": "<family>"}]`).
Red: a subscription to an `internal` family by another domain than the family's. A family may say `domain`; without
it its owner counts as the domain. Not judged, each by name: a subscription to a family the catalogue does not
hold, one with another visibility than the two, or an internal one with neither domain nor owner.

It misses: subscriptions that are in infrastructure code and not in a JSON list. The rule asks for the
infrastructure's subscriptions, so it is held only where the project keeps the list.

## The word scans

Each compares whole words, so a name inside a longer identifier is missed, and a comment or a string counts.
Without its names and places a scan is not judged. None binds a rule until its false hits are measured.

- `shared-words` (arch.shared.2): option `domain-words` under place `shared`, letter case aside. It misses a
  domain word the option leaves out, and logic that names none.
- `foreign-enums` (service.contract.14): option `enums`, `[{"service", "words"}]`, in another service outside its
  `edge` folder (option `edge-folder`). It misses a copied type name the option leaves out.
- `visibility-owner` (service.authz.5): option `visibility-functions` outside place `visibility-owner`. It misses
  filtering written without those functions.
- `job-runs` (service.jobs.1): option `job-run-table` outside place `job-recorder`. It misses a run log of
  another shape, and the operations contract. The migration that creates the table is found too.

## live-reads (dynamodb.writes.5)

Red: a function named in option `live-reads` whose text does not name the attribute of option `ttl-attribute`,
and a named function no code declares. A function's text is told by its indentation, so the code is formatted.

It misses: a read the option leaves out; whether the attribute is compared with the time, or only named, a
comment counting; a check made by a helper the read calls, or a filter kept outside it, which is found red. So are these, as "no code declares it" though one does: a class field
or object property holding an arrow, `const x = async function`, a generic arrow, and a method whose parameters
span lines or whose return type holds a `{`. The attribute is one word with its case: a Go read comparing the
field `ExpiresAt`, with `expiresAt` only in its tag, is red.
