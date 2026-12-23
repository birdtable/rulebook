# licence-exceptions

Holds the licence rules (`supply.licences.1` to `.3`) over the package manager's own licence list: every
licence is on the allowlist, every direct dependency is in the list, a patched package is not under a weak
copyleft, and a dated exception covers one named package and one licence, only as a development dependency,
until it expires. It reads the list, the manifests, the lock file and the patches folder, and scans no package
files.

```sh
pnpm licenses list --json > all.json
pnpm licenses list --json --prod > prod.json
node check.mjs --all all.json --prod prod.json --exceptions licence-exceptions.json
```

It also reads `package.json` (`--manifest`, once for each package of a workspace), `pnpm-lock.yaml`
(`--lock`, version 9) and `patches/` (`--patches`).

The allowed licences are those of `supply.licences.1`. A project with its own list passes it with
`--allowed allowed.json`, which replaces the book's:

```json
{ "allowed": ["MIT", "Apache-2.0", "ISC"] }
```

That list may never name AGPL, GPL, SSPL, `UNLICENSED` or an unknown licence, nor LGPL, which passes only by
a dated exception. Each is refused by name, as is an expression in place of one id.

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
(see `presets/eslint/README.md`).

It has no dependency. Its tests run on the node `tools.yaml` pins:

```sh
node --test test/check.test.mjs
```
