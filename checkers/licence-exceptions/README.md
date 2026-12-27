# licence-exceptions

Holds the licence rules (`supply.licences.1` to `.3`) over the package manager's own licence list: every
licence is on the allowlist, every direct dependency is in the list, a patched package is not under a weak
copyleft, and a dated exception covers one named package and one licence, only as a development dependency,
until it expires. It reads the list, the manifests, the lock file and the patches folder, and scans no package
files.

```sh
pnpm licenses list --json > all.json
pnpm licenses list --json --prod > prod.json
node cli.mjs --all all.json --prod prod.json --exceptions licence-exceptions.json
```

It also reads `package.json` (`--manifest`, once for each package of a workspace), `pnpm-lock.yaml`
(`--lock`, version 9) and `patches/` (`--patches`).

The allowed licences are those of `supply.licences.1`. A project with its own list passes it with
`--allowed allowed.json`, which replaces the book's:

```json
{ "allowed": ["MIT", "Apache-2.0", "ISC"] }
```

`classes.json` holds the ids the rulebook has judged, each permissive, weak or strong copyleft. A project's list
may name a permissive one, and `MPL-2.0`. An exception may name a permissive or a weak one, never a strong one.
Any other word is refused by name, as is an expression in place of one id.
So a project's list can only narrow the book's: a permissive id the book's list does not hold is refused.

The exceptions file is the project's own:

```json
{
  "exceptions": [
    { "package": "name", "licence": "SPDX-id", "expires": "YYYY-MM-DD", "reason": "why" }
  ]
}
```

It refuses:

- an exception past its expiry day (it holds through that day; `--today` names the day, today in UTC when unset);
- an excepted package that is in the `--prod` list, so it ships;
- a second exception for one package, a licence expression or a package pattern in an exception, or a package
  whose licence is not the one its exception names;
- a package whose licence is not on the allowlist and that no exception names;
- a list with no package in it;
- a direct dependency that the list does not hold, unless the lock file marks every install of it optional
  (`workspace:` and `link:` folders are our own);
- a licence that is missing or is not SPDX text;
- a patched package under a weak copyleft, whether pnpm or patch-package records the patch.

`MPL-2.0` passes the book's list for a package used as published. A patch is found; a fork or a vendored copy
is not, and review holds those.

`sonarjs-exceptions.json` holds the two exceptions a project needs for `eslint-plugin-sonarjs` 4.2.3
(see `docs/tools/eslint.md`).

An error names the file, and the place where it knows one. The folder it is started in is the project's root, and a path inside the
project that a link leads out of it is refused.

A runner calls `check(input)` instead, with the entries `allowlist` (`supply.licences.1`), `spdx` (`.2`) and
`exceptions` (`.3`). An entry's `made` holds the two lists, `all` and `prod`. Among the tracked files it
takes the `pnpm-lock.yaml` nearest the top, beside it `licence-exceptions.json`, `patches/` and
`allowed.json`, and the `package.json` of each folder the lock names under `importers`. The option `today`
names the day, today in UTC when unset.
An entry whose files are missing is not judged, and says why.

What it does not see:

- `--prod` is not held to be part of `--all` or complete (`{}` passes), and what ships is not held to a stricter list.
- `--today` is not compared with the clock, and an expiry may lie any time ahead.
- An exception that nothing needs is not a finding.
- A licence with `WITH` alone, a `jsr:` dependency and an id in lower case are findings.
- A package optional in every lock entry and not installed here is not judged; a lock other than version 9 exits 2.

It has no dependency. Its tests run on the node `tools.yaml` pins:

```sh
node --test test/check.test.mjs
```
