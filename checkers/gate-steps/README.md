# gate-steps

The checks of the steps a project's gate runs, and of its line ends. A release holds it, and two proposed rules,
`go.cycle.5` and `supply.intake.12`, bind an entry of it each; [rulebook-checks](../rulebook-checks/README.md) runs
what a project's config names.

`check(input)` in `check.mjs` takes `{entries, files}` and gives `{findings, notJudged}`. It reads no disk, runs no git
and starts no program. `files` maps a path to its text: the whole tree, since an entry also asks which files are there.

| Entry | A finding where |
|---|---|
| `softened-gate` | a gate file, a `package.json` script or a Makefile switches off a failure of its own: `continue-on-error` or `ignore_error` set true, a recipe line that starts with `-` and does more than clear up, or a flag such as `--exit-zero`, `--issues-exit-code=0`, `--passWithNoTests` or `--if-present` |
| `shell-linted` | a shell script is linted by no shellcheck step |
| `line-ends` | the root `.gitattributes` fixes the line ends of no path `*` |
| `module-sums` | a Go project's gate never runs `go mod verify` |
| `vet-32-bit` | a 32-bit target is built and not vetted |
| `go-race-release` | the project starts goroutines and the release gate runs no `go test -race` |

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
