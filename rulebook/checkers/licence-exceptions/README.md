# licence-exceptions

Holds `supply.licences.3`: a dated licence exception covers one named package and one licence, only as a
development dependency, and fails once expired. It reads the package manager's own licence list and scans no
files itself.

```sh
pnpm licenses list --json > all.json
pnpm licenses list --json --prod > prod.json
node check.mjs --all all.json --prod prod.json --exceptions licence-exceptions.json
```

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
- a package whose licence is not on the allowlist of `supply.licences.1` and that no exception names;
- a list with no package in it.

`MPL-2.0` passes here, and the list cannot show whether the package is used as published: review holds that.

`sonarjs-exceptions.json` holds the two exceptions a project needs for `eslint-plugin-sonarjs` 4.2.3
(see `presets/eslint/README.md`).

It has no dependency. Its tests run on the node `tools.yaml` pins:

```sh
node --test test/check.test.mjs
```
