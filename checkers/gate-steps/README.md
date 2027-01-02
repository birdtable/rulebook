# gate-steps

The checks of the steps a project's gate runs, and of its line ends. A release holds it, and two proposed rules,
`go.cycle.5` and `supply.intake.12`, bind an entry of it each; [rulebook-checks](../rulebook-checks/README.md) runs
what a project's config names.

`check(input)` in `check.mjs` takes `{entries, files}` and gives `{findings, notJudged}`. It reads no disk, runs no git
and starts no program. `files` maps a path to its text: the whole tree, since an entry also asks which files are there.

| Entry | A finding where |
|---|---|
| `supply-release-2` | a named release workflow pushes a tag before the API compare |
| `secrets-scanned` | the commit hook runs no `gitleaks` over the staged changes, the pre-push hook runs none over the history, or either call lacks `--redact` |
| `softened-gate` | a gate file, a `package.json` script or a Makefile switches off a failure of its own: `continue-on-error` or `ignore_error` set true, a recipe line that starts with `-` and does more than clear up, or a flag such as `--exit-zero`, `--issues-exit-code=0`, `--passWithNoTests` or `--if-present` |
| `shell-linted` | a shell script is linted by no shellcheck step |
| `line-ends` | the root `.gitattributes` fixes the line ends of no path `*` |
| `module-sums` | a Go project's gate never runs `go mod verify` |
| `vet-32-bit` | a 32-bit target is built and not vetted |
| `go-race-release` | the project starts goroutines and the release gate runs no `go test -race` |
| `golden-written` | a test a gate runs writes its golden files: `-update`, `-u`, `--update-snapshots` and the like, or `UPDATE_GOLDEN` set before it |
| `cached-test-run` | a test run at a push may be answered from a cache (`go test` without `-count=1`, `turbo` without `--force`, `nx` without `--skip-nx-cache` or `--skipNxCache`), or takes only the tests of what changed |
| `own-scripts-gated` | the project has shell or `.mjs`/`.cjs` scripts, and no step of its push hook lints them or none tests them |
| `runner-flags-once` | a race or shuffle flag of the test runner is written in more than one gate file |

What an entry cannot read is in `notJudged` with the reason, and is never a pass: a shellcheck step fed by a pipe,
`xargs`, a substitution or a variable; a gate that calls a shared workflow, a Makefile or a script for its module sums;
a `GOARCH` set by a matrix, a variable or `export`.

In a YAML file a command is the value of `run`, `cmd`, `sh` or `script`, a bare item or block line under them or under
`cmds`, or a task written short in a task file, and in `package.json` a script: a step's name or a description is never
one. A command whose failure is lost (a `||` with no `exit`, `return` or `false`, a pipe after it, an `if` without `!`,
`continue-on-error` or `ignore_error` in its file) cannot stop a gate, and is in `notJudged` unless another one covers
the same.

What it does not see: gate files are read line by line and not as YAML, a Makefile's recipes are read by `go-race-release` and `softened-gate` alone, a flow
mapping is read only as an `env:`, and nor are shellcheck's own findings, files already committed with CRLF, or
`.git/info/attributes`.

Also not seen: one `go mod verify` counts for every module of the tree, and one that an action from outside runs is not
found; a script with no first line is no shell script here; the `if:` or the schedule of a step is not read; a platform
given to a container build is not a 32-bit build. A runner of many linters that does not name shellcheck is red. A
script called with `|| true`, or from a file with `continue-on-error`, still counts by its own shellcheck lines. A
`package.json` script counts where a gate is seen to run it by its name; one run through another program is not seen.

`test/check.test.mjs` runs every entry over made-up trees.

`golden-written` and `cached-test-run` read the hooks and workflows, and follow a command into the root's Makefile or
Taskfile, a script of the root's `package.json` or a shell script; `cached-test-run` leaves out the hooks of a commit.
They hold a part of `tests.generated.5` and `tests.selection.1`. Where no gate is seen to run a test, or something is
run that is not read and nothing is found, the entry is in `notJudged`.
A `go test -c` runs nothing and is no test run. `TURBO_FORCE` and `NX_SKIP_NX_CACHE` set to `true` count as the flag,
before the command or on a line of their own in its file, whichever step that line is for.
They do not see any other variable set by an `env:` mapping, a runner that writes a new golden by default, a program
other than a test runner that writes golden files, a person's approval, selection a repo has declared, a run narrowed by
`-run`, `-short` or a path, or a cache set up outside the command.

`go-race-release` takes the place `releaseGate`, the path patterns of the release gate's files. A comment, a step's name
and an `echo` are no command. A call of `make` or `task` by a plain target name is followed into the root's own Makefile or
Taskfile, and one step further where a target only needs or calls another. A variable as the name, an include, another
folder, a script or a shared workflow is in `notJudged`, by name.
It does not see which packages the run covers, whether it passed, the run after a local change, or the pre-push budget.

`softened-gate` holds a part of `gates.plants.5`, the flag that softens a finding or an exit. It does not see a missing
tool or an empty input that a check passes over by itself, a `|| true`, a flag not on its list, or the same setting in a
tool's own config file. It cannot tell a workflow that gates from one that does not, so every workflow is read: an upload
step that may fail, and a report step beside a gating one, are findings. A recipe line that only removes, makes a folder
or stops a process or a container may start with `-`; `--if-present` over many packages and
`--no-error-on-unmatched-pattern` on the files a hook hands over are passed.

`own-scripts-gated` holds `gates.plants.12`: it follows the push hook into the root's Makefile or Taskfile, a script of the
root's `package.json` or a shell script. It does not see which scripts a step takes, `.js` and `.ts` scripts or a tool's
`*.config.mjs` file, or whether a test step tests the scripts at all. A file gragas placed is no script of the project's:
one that `.gragas/lock.json` names below `.gragas/presets/` and whose bytes have that row's digest. `runner-flags-once` holds a part of `tests.runners.3`: it does not see the leak check,
whether the one place is the shared preset, a runner's own config file, a flag held in a Makefile or shell variable, or
one in a shell script a gate file calls.

`supply-release-2` takes two places: `release-workflows`, the path patterns of the release workflows, and `api-compare`,
the command or commands that compare the API (`["oasdiff:breaking"]`: a colon stands for the
space between a command's words, which a place does not take, so `npm run api:compare` cannot be named). A tag push is `git push` with `--tags`,
`--follow-tags`, `--mirror`, `tag`, a `refs/tags/` ref or a version-like ref (`v2`, `2.0`), `gh release create` without
`--draft`, or `gh release edit --draft=false`. In a workflow that a release, a pushed tag or
`on: create` starts, no tag push counts, git's neither: the release's tag is out already, so the compare is late there.
The compare holds
it from earlier in the same job or from a job it needs. In `notJudged`: a push whose ref is a variable, a compare that
can fail and stop nothing, a shared workflow before the push, a needs list over several lines, a `make` target, task,
script or action named for the compare's program where no compare is read, a named file that is not tracked, and no tag push at all.
It does not see a tag made by an action or an API call, a tag pushed by hand, a tag push inside a script the workflow calls, a step's own `if:`, or whether the step
compares against the last release. It misses a workflow that a tag-started one starts by `workflow_call` or `workflow_run`,
whose pushes are judged as if no tag were out, and a workflow started by a tag and by hand, whose `gh release create`
is passed over.
