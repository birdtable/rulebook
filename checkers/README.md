# Checkers

The rulebook's own checkers, one folder each, built and tested here. A release holds a checker that has a
row in `rulebook/checkers.jsonl`.

| Folder | What it holds |
|---|---|
| `eslint-plugin` | the rulebook's own ESLint rules |
| `go-analyzers` | the Go analyzers, built as one vet tool |
| `cli-driver` | the program that runs a built CLI in a project's CI and records the run: it judges nothing |
| `licence-exceptions` | the check of dated licence exceptions |
| `coverage-floor` | a check of each file's committed coverage floor, which a project runs itself: no rule runs it |
| `tsconfig-overlay` | the check of what a project compiler file sets |
| `lint-reports` | the checks of what ESLint wrote in the project's CI: a test file's config, root config files, output folders |
| `package-pins` | the check of a pnpm repository's manifest pins, install allowlist and Node major |
| `built-web` | the checks of the built web output: server entries, size budgets, script and outside origins |
| `design-values` | the checks of the token file and the brand record: contrast, logo colours and hashes |
| `project-config` | the checks of the manifest and compiler files: strictness, its reasons, test plugin pins, browser targets |
| `stylesheets` | the checks of the stylesheets: reduced motion, mode blocks, class prefix, token reads |
| `web-source` | the checks of which files a web project holds, and of its message files |
| `gate-records` | the checks of exceptions, parked items, quarantine, metrics, budgets, ceilings and legacy files |
| `gate-steps` | the checks of the steps a project's gate runs, and of its line ends |
| `baselines` | the checks of registered baselines and the files they suppress |
| `web-budget` | the checks that a web program's budgets only shrink |
| `docs` | the checks of a project's documents and the files they name |
| `change-records` | the checks that a change brings its record: intake, signatures, documents, contract tests, ids, budgets |
| `dependency-records` | the checks of dependency records: age waivers, pilots, peer ranges, the ban and test-only lists, a shared package's manifest |
| `measure-records` | the checks of the records of gate costs, shape rule rates and pilot lists |
| `command-tree` | the checks of a program's stored command tree and the files beside it |
| `copied-files` | the checks of copied and generated files |
| `contracts` | the checks of a program's committed API and event contract: its schemas, its readers and its pins |
| `env-files` | the checks of a repository's environment files: a key named like a secret where the browser can read it |
| `fuzz-targets` | tests.generated.1: a parser package has a fuzz target with seeds checked in |
| `test-records` | the writers of the recorded runs gragas judges a project's tests, checks and lint by: they judge nothing |
| `rulebook-checks` | the program that runs the `check(input)` checkers in a project's CI |
| `structure` | the checks of a project's folders, owners, lists and dependencies |
| `name-lists` | the checks of a name or a list a project keeps, compared with its code |
| `layers` | the checks of a project's declared layers and modules against its paths and imports |
| `sql-files` | the check of migrations and SQLite schema files |
| `unit-files` | the check of systemd and launchd service files |
| `schema-run` | the script that replays migrations in a project's CI and records what the live schema holds: it judges nothing |

A checker's tests lie in its `test/` folder (`tsconfig-overlay` has `against-compiler/` too); `go-analyzers` keeps them beside its packages under `internal/` as well.

The Go module path of `go-analyzers` names `checkers/go-analyzers`, the folder's own place.

## The input

Every `check(input)` reads its input through `input.mjs`, a file each checker's folder holds a copy of.

```
{entries: [{entry, options?, places?, baseOptions?, basePlaces?, made?}], files: {path: text or null},
 sha256?: {path: digest}, links?: {path: the link's own text}, submodules?: [path],
 base?: {files, sha256?, links?, submodules?}}
```

- `made` holds, by the name the entry gave it, a file the CI wrote, `{path, sha256, bytes, text or null}`, or a
  folder, `{path, files}`. None of them is tracked, and none is among `files`.
- `files` holds every tracked file, `null` where it is there without text. A check that reads such a path leaves
  its entry not judged. A scan of every file passes over a binary file by its name, a link to a tracked file
  of the same ending and a submodule, whose content is not the project's.
- A file's digest is the one in `sha256`; a link's is that of the link's own text, and a submodule has none. A check
  does not take a digest from the text.
- `base` is the whole tree at the merge base, and is left out where there is none.
- `basePlaces` and `baseOptions` are what the entry held in the merge base's settings: left out where there is no
  merge base, `null` where those settings can't be read, `{}` on a first adoption. An entry that compares a file with
  the base's is not judged where `basePlaces` is `null` or names a path that is named no more, and says in a note
  where the base has no such file and none may have moved.
  An entry that reads by patterns is also not judged where a place the base named is named no more, or a file the
  base's settings took is still there and taken no more. An entry that compares nothing with the base takes its
  options as they stand, so a change that loosens one passes there without a word.
- A check answers `{findings, notJudged, notes?}`. A note, `{entry, message}`, is a line that is no finding.
- `places` holds what a project says where its files lie. `options.today`, `YYYY-MM-DD` in UTC, is the runner's day.
- `baseOptions` and `basePlaces` are what the same entry held at the merge base. `{}` is that it held none there, as
  in a project's first change with checks. `null` is that it can't be known, so a check that needs it leaves its entry
  not judged. Both are left out where there is no `base`.
- An answer is `{findings, notJudged, notes?}`. A note, `{entry, message}`, is for what a reader should know and is no
  finding, such as that there was nothing to compare with yet. It is printed, and changes no count and no exit code.
