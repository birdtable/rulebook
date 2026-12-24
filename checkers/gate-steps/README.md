# gate-steps

The checks of the steps a project's gate runs, and of its line ends. It is **not in a release yet**, as no checker in
this folder is, and no runner calls it, so no rule is enforced by it.

`check(input)` in `check.mjs` takes `{entries, files}` and gives `{findings, notJudged}`. It reads no disk, runs no git
and starts no program. `files` maps a path to its text: the whole tree, since an entry also asks which files are there.

| Entry | A finding where |
|---|---|
| `supply-release-2` | a named release workflow pushes a tag before the API compare |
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

What it does not see: gate files are read line by line and not as YAML, a Makefile's recipes are read by `go-race-release` alone, a flow
mapping is read only as an `env:`, and nor are shellcheck's own findings, files already committed with CRLF, or
`.git/info/attributes`.

Also not seen: one `go mod verify` counts for every module of the tree, and one that an action from outside runs is not
found; a script with no first line is no shell script here; the `if:` or the schedule of a step is not read; a platform
given to a container build is not a 32-bit build. A runner of many linters that does not name shellcheck is red. A
script called with `|| true`, or from a file with `continue-on-error`, still counts by its own shellcheck lines.

`test/check.test.mjs` runs every entry over made-up trees.

`go-race-release` takes the place `releaseGate`, the path patterns of the release gate's files. A comment, a step's name
and an `echo` are no command. A call of `make` or `task` by a plain target name is followed into the root's own Makefile or
Taskfile, and one step further where a target only needs or calls another. A variable as the name, an include, another
folder, a script or a shared workflow is in `notJudged`, by name.
It does not see which packages the run covers, whether it passed, the run after a local change, or the pre-push budget.

`supply-release-2` takes two places: `release-workflows`, the path patterns of the release workflows, and `api-compare`,
the command or commands that compare the API (`["oasdiff breaking"]`). A tag push is `git push` with `--tags`,
`--follow-tags`, `--mirror`, `tag`, a `refs/tags/` ref or a version-like ref (`v2`, `2.0`), `gh release create` without
`--draft`, or `gh release edit --draft=false`. In a workflow that a release or a pushed tag starts, `gh` makes no tag
push: the tag is out already. The compare holds
it from earlier in the same job or from a job it needs. In `notJudged`: a push whose ref is a variable, a compare that
can fail and stop nothing, a shared workflow before the push, a needs list over several lines, a `make` target, task,
script or action named for the compare's program where no compare is read, a named file that is not tracked, and no tag push at all.
It does not see a tag made by an action or an API call, a tag pushed by hand, a tag push inside a script the workflow calls, a step's own `if:`, or whether the step
compares against the last release.
