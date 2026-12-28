# Coverage floor

Holds `tests.measures.13` for a project that turns it on: a changed file's line coverage does not fall below its
committed floor, and a floor only rises. Run it where a change lands, never in the inner loop.

The coverage run writes a `json-summary` report. With Vitest and `@vitest/coverage-v8`:

```js
// vitest.config.js
export default {
  test: { coverage: { provider: "v8", reporter: ["text", "json-summary"], include: ["src/**"] } },
};
```

Vitest's `coverage.thresholds.autoUpdate` raises the global figures only, so the floor per file is this checker's:

```sh
git show origin/main:./coverage-floor.json > base-floor.json
git -c core.quotepath=false diff --name-only --relative origin/main...HEAD > changed.txt
vitest run --coverage
node check.mjs --summary coverage/coverage-summary.json --floors coverage-floor.json \
  --base base-floor.json --changed changed.txt
```

Run these in the folder that holds `coverage-floor.json`: `--relative` gives the paths from there. A path that git
still quotes ends the check with 2.

`--raise` writes each higher figure into `coverage-floor.json`; commit it. It lowers none, so a file that must
lose coverage needs its floor edited by hand and an exemption from the rule.

The project's first floor file is `{}` followed by one `--raise`. A new file gets its floor at the next `--raise`.
A deleted or renamed file's entry may be removed.
An entry that names no file is passed over, a mistyped one too; where no entry names a file, the check ends with 2.
