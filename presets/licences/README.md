# Licence check

The allowed licences of `supply.licences.1` and `supply.licences.2`, and the form of a dated exception
(`supply.licences.3`). The check is `checkers-held/licence-exceptions` in the rulebook's repository, which reads
the package manager's own licence list. A release does not carry it.

```sh
pnpm licenses list --json > all.json
pnpm licenses list --json --prod > prod.json
node check.mjs --all all.json --prod prod.json --allowed allowed.json --exceptions licence-exceptions.json
```

A project takes `allowed.json` as it is and writes its own `licence-exceptions.json`, which starts empty:

```json
{ "package": "name", "licence": "SPDX-id", "expires": "YYYY-MM-DD", "reason": "why" }
```

- The list is the book's. `MPL-2.0` is for a package used as published: a patched one fails, and a fork or a
  vendored copy is what the check cannot see. A project that wants a shorter or longer list passes its own.
- The check reads `package.json` (`--manifest`, once for each package of a workspace), `pnpm-lock.yaml` and
  `patches/`. A direct dependency missing from the list fails, unless the lock file marks it optional.
- A Go program passes the same ids to `go-licenses check ./... --allowed_licenses=`.
