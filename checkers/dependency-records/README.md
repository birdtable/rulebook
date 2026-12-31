# dependency-records

The checks of what a project depends on, over its manifests, lock file and records. A release will hold it
once it has its row, and [rulebook-checks](../rulebook-checks/README.md) runs what a project's config names.

`check(input)` in `check.mjs` takes the [runner's input](../README.md#the-input) and gives `{findings, notJudged}`. It
reads no disk, runs no git and starts no program. `read.mjs` and `input.mjs` are the shared copies.

| Entry | Places | Options | Made |
|---|---|---|---|
| `supply-age-3` | `age-waivers` | `workspace` | |
| `supply-health-2` | `manifests`, `browser-manifests`, `pilot-record` | `lockfile` | |
| `supply-install-5` | `override-record` | `lockfile`, `workspace` | |
| `supply-intake-7` | `manifests`, `banned-libraries` | `replaced` | |
| `supply-intake-10` | `test-only` | | `build-list` |
| `supply-bumps-6` | `shared-manifests` | | |
| `supply-bumps-7` | `shared-manifests` | `check-tools`, `peer-tools` | |

`browser-manifests` is `[]` in a project with no browser program.

## The records

- `age-waivers`: `{"security": [{"package", "advisory"}], "waivers": [{"packages", "reason", "owner", "clear"}]}`.
  A name of `minimumReleaseAgeExclude` is covered by a row that names it, or names its package with no version.
- `pilot-record`: `{"pilots": [{"name", "removal"}]}`.
- `override-record`: `{"overrides": [{"package", "peer", "reason"}]}`. The override itself stands in pnpm's
  `overrides` or `peerDependencyRules.allowedVersions`; both are asked for.
- `banned-libraries`: the ban list `change-records` reads.
- `test-only`: `{"test_only": [{"name"}]}`. A name takes the module and the paths below it.
- `build-list`: what `go list -deps` wrote, one name a line, or the bundler's JSON list of names or paths.

## Misses

- supply.age.3: that an advisory id resolves needs the network and is not seen; a date that is past passes, and so
  does a row nothing uses; exclusions set outside the workspace file are not read.
- supply.health.2: a development dependency is not judged on the web, though a bundler may ship it; a browser
  dependency is one of a manifest the project names as a browser program's; the 0.x packages a pilot brings in
  are not traced; a pilot is not labelled beyond its name and removal path; only direct requirements are read.
- supply.install.5: majors alone are compared, so a range that leaves out a minor passes; a sibling of the
  workspace, `peerDependencyRules.allowAny` and a lock file of another version than 9.0 are not read; a replaced package is simply gone.
- supply.intake.7: only packages of the list are known; a package only the lock file names is not seen.
- supply.intake.10: what the project does not mark is not seen; the build list is trusted as the job wrote it.
- supply.bumps.6: a Go module's version is its tag, which is not in the input.
- supply.bumps.7: a tool is a check, lint or compiler tool only if the lists name it.
- `replaced`, `check-tools`, `peer-tools`, `lockfile` and `workspace` are not compared with the merge base's, and no
  record is.
