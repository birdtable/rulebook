# Command line programs

Type: guide. Status: current. As of 2026-12-22.

This is the guide of the cli part. It sums up what the rules of this part ask of a command line program. Each sentence carries its own word: "must" is held by a rule of that strength, "should" is the expected way, "may" is a choice, and "advice" is a suggestion no rule holds.

## Purpose

A command line program is read by people and by other programs, and it changes their machines. This guide covers endings, output, writing commands, files, settings, errors, terminals, the shared look, outside programs, proof and layout.

## How a run ends

One documented table of exit codes must hold in every language, tested against the code and the built binary: 0 done, 1 failed or findings, 2 usage, 3 busy, 4 not ready, 5 refused, 6 declined. A refusal, a declined run and a failure must never share a code. The codes must be imported from one leaf package and declared nowhere else. `--version` must print the release tag, the commit and the toolchain version, and `version --json` must give the same as one JSON document.

## What it prints

With `--json`, standard output must carry exactly one JSON document that names its contract version, and everything else must go to standard error; a command that follows a stream must print one JSON object for each line. Without it, the answer must go to standard output and diagnostics to standard error. The format must be decided once, in the shared root, and a command file must not hold an encoder call. The shared flags must be registered once by the shared module. A command with no document of its own must print the shared result type.

Each command's help and JSON output must have a protected golden read by a person, and the command tree must be written to a committed file and compared with the last tag. A value the program could not establish must be shown as unknown or null with its reason, never as zero, false, healthy or a default. A number must be shown no finer than its source resolves, and an estimate must be marked.

## Commands that write

A command that writes must take one of two declared forms: it needs `--apply` and its dry run writes nothing, or it writes only a draft that a later act makes effective. A dry run's plan and a read answer's plan must come from one function. A second run must change nothing or say there is nothing to do, and an operation whose goal already holds must return success. Writes must be serialised through the store's own locking and stay inside the scope the command names. A multi-step operation must say whether it rolls back, resumes or has no rollback. A change that can lock the owner out must refuse until the new way in is seen to work.

Help must be true and complete: each command has a one-line summary, its usage, its flags, two examples and what it writes. Verbs not yet built may be listed as data and kept out of the command tree. Commands must read as group, verb and noun, with verbs from one shared list, and a flag must mean the same in every command. A mistyped command must print the nearest match on standard error and end with the usage code. A bare command must never hang. Work over 2 seconds must show progress, and every run must read the same way. A changed command or menu should show its terminal transcript in the change.

## A person's files and records

A command must write each file aside, flush it, rename it into place and flush its folder, and keep the old mode and owner. In a settings file a person wrote it must edit only the lines it owns. A change to a file another program ships must go into that program's override file. After a writing step the command must read the machine again, and report done only when the intended state holds. A run record must keep a copy of each changed file and its digest, and undo must refuse when a file no longer has that digest. A restore must write into a fresh folder and refuse an existing path; an in-place restore must have its own flag, with a dry run that lists every file it replaces. A program must never rewrite shared state, and uninstall must keep user state unless told otherwise. Every record must carry a version and the same fixed fields.

## Settings and secrets

Settings must come through one declared helper, and the program must document which sources it reads, in the order flag, environment, file, default. An unknown key in a file a person wrote must be refused, and so must a renamed key, with the command that migrates it. A missing file must mean the defaults, and a file that exists and cannot be read must be an error. Each setting must have one home file, and every key and variable a reader, a default and a documented refusal. A migration must be a dry run first and prove the new file means the same. Paths must come from one helper. A secret must never come from a flag or be printed. The environment must be read only in the config and terminal modules. A file that decides what runs as root must be refused when another account could write it.

## Errors

An error for a person must name the next step. A refusal must be one value, a word from a closed list with a line to paste, carrying what was observed and the valid choices and never a secret or blame. Text the program did not write must have its control sequences removed before it reaches a terminal. Words for a person must reach them only through the shared module, and every outcome must be a result the renderer prints.

## Terminal and no terminal

Output that does not go to a terminal must have no colour, animation, banner or question. A non-empty `NO_COLOR` must win over every other colour setting. Width must come from the terminal, else `COLUMNS`, and never pass 96. A question must never be asked when nobody can answer it; one shared `--yes` must answer every yes or no question, a destructive step excepted. A destructive step must need the thing's own name, typed at a terminal or given as `--confirm NAME` without one, which a blanket `--yes` never answers. Each question must name the flag that answers it. Accessible mode must give plain questions and no banner. A pager must be used only at a terminal, and plain output must carry the same facts as coloured output.

## One look

A program that ships to users must take its look from one shared module, by version, and exactly one of its modules may write to the terminal or read from it. One token file must be the source of every colour, with text colours contrast-tested. Counts and sizes must go through the shared helpers, and tables must keep their columns. The closing words must be a closed set of eight: done, findings, failed, usage, busy, not ready, refused, declined. A dry run must end with one footer that names the flag.

## Outside programs

Every outward effect must go through a wrapper that records it. An outside program must be run by absolute path with a fixed list of arguments, a limit on its output and a deadline. A child used as a plug-in must get a bare environment and no secret.

## Proof

The main journeys must run in a test terminal at 80 columns against expected output the checks cannot rewrite, and at 60 and 40 columns held to properties. A screen may have one golden for each output, updated only by a person. A terminal journey may read until its expected last frame and never for a fixed time.

## Laying out the files

It is advice to give each command family its own package, to join them with a generated file and no `init` functions, and to keep each command's documents beside its code, so that two changes to two commands do not meet in one file. The golden snapshots of a command's `--help` and `--json` output must be kept beside that command.

## Advice: laying out the files in detail

Where advice here touches something the first half requires, the first half holds.

The rest of this guide is advice: how to arrange a command line program's files so that several builders, human or agent, can each add a command in the same week and seldom edit the same line. It is written for any project. The samples are Go; what carries over to any language with packages is the shape (a folder per entry, a generated join, a test that walks the joined result), while the type names and the cobra call are Go's. A source key in parentheses names a program that does the same thing, and the keys are in `sources.jsonl`: gh-root-join, kubectl-cmd-join, cargo-commands-mod and terraform-commands show a hand-written join of per-command packages; hugo-commands one file per command; git-command-list the command list kept as data; docker-commands-register registration from init functions; kubectl-cmd-sanity and gh-help-test cross-cutting checks that walk the command tree; helm-golden-output one golden per command; gh-gen-docs and kubectl-verify-docs generated documents, left uncommitted or committed and compared.

## Advice: why a layout matters

Most programs grow a command by adding a row to a table, a line to a root file, an entry to a menu, a paragraph to a help page and a line to a golden that lists everything. With one builder that is a short walk. With ten builders in a merge queue, every one of those shared files is a place two changes meet, and a meeting costs a rebase, a full run of the checks and often a new review. Programs with a few people resolving a few merges a day live with this; a queue of builders feels each one. The layout below removes the meeting places instead of resolving them.

## Advice: eight principles

1. **One owner per file.** It helps when a change to one feature touches only files that feature owns, so two builders on two features do not edit the same line.
2. **A folder of entries instead of a list.** It helps to keep a list that grows by one row per feature (commands, gate members, marks) as one file per entry, so that adding is a new file and no shared line.
3. **Generated joins over hand-kept tables.** Where the program needs one table, we suggest a generator that renders it from the entries, held by a check such as `gen --check`. A conflict in a generated file is then settled by running the generator and taking the result.
4. **Cross-cutting checks as tests that walk the joined result.** "Every command has two examples" works well as one test over the tree instead of a column every builder fills.
5. **Tests, goldens and documents per feature.** The first half says where the `--help` and `--json` goldens live. We suggest the other tests and documents sit beside the code they cover, with no one help snapshot for the whole program.
6. **Protection per feature.** A protected pattern with one `*` segment lets a verdict cover only the changed feature's files.
7. **A static join.** We suggest compiling the join in, with no plug-ins and no `init`, so the set of commands does not depend on an import side effect.
8. **Generated indexes.** A person reads an index, and the generator edits it.

## Advice: a general tree

```
cmd/<program>/main.go            wiring only: ports filled, root run, exit
internal/cli/kit/                the row type, the registry, the base verb list,
                                 the session and host interfaces, shared flags, the one --json encoder
internal/cli/cmd/<family>/       one package per command family: its row, its command,
                                 its tests, its goldens (testdata/), its notes
internal/cli/planned/<name>.yaml one file per command decided and not built
internal/cli/root/               the root, the menu, help rendering, and the generated join
internal/core/api/               the operations every command calls, and the result types
internal/core/<context>/         one package per bounded context
internal/port/ and its fake      interfaces, and the in-memory stand-in
internal/host/<tool>/            one adapter per outside tool
internal/journeys/               tests of the built binary; testdata/<command>/ per command
internal/dev/<generator>/        the repository's own tools (gen, gate, layers, surface)
layers.yaml                      the layer table, with folder patterns so a new package adds no line
gate/exemptions.yaml             one exception format: path, rule, reason, owner, expiry
gate/members/<id>.yaml           one gate member per file, once a single file gets in the way
docs/                            hand-written typed docs, plus generated indexes and tables
```

The names are a sample. What the layout fixes is the shape: a kit that every command imports and that imports no command back, one package per command family, a `planned/` folder, a root that joins and does little else, and generators under the repository's own tools.

The kit imports the shared module for the mechanisms several programs need (writing a file, taking a lock, drawing a word), and a command's own folder reaches them through the kit. The architecture guide says more on how shared code is chosen and held.

## Advice: where a command's parts live

We suggest keeping code, metadata (the row), help text, examples, flags and the command's notes in `internal/cli/cmd/<family>/`, and the built binary's journey goldens in `internal/journeys/testdata/<command>/`. The first half says where the `--help` and `--json` goldens go.

It helps when a command package sets no run hook that the root owns: the persistent pre-run and post-run, with or without the error return. A package that sets its own replaces the root's hook rather than adding to it, so the shared refusals and the write claim are skipped without any error, and with one join per package no shared line is left to catch it. A test that walks the joined tree and fails on any command that sets one catches it.

We suggest one package per family rather than one per verb: verbs that share a context and a plan screen live together, one file per verb. A root-level journey (a mistyped command, no command, the settings file) is then the only golden that belongs to no command.

## Advice: the row

We suggest declaring a command once, in a typed value next to the command that builds it:

```go
package status

// Row is the one declaration of status.
var Row = kit.Command{
	Name: "status", Order: 41,
	Context: kit.InProject, Ends: kit.EndsListing,
	Summary:  "Say what applies to this project and which versions are in play",
	Examples: [2]kit.Example{{"tool status", "say it"}, {"tool status --json", "as one JSON document"}},
	Exits:    kit.Words("done; not ready"),
	JSONKind: "status",
	Menu:     kit.Menu{Lead: kit.LeadProject, Rank: 1},
}

// New is the command, drawn through the terminal port.
func New(s kit.Session) *cobra.Command { /* ... */ }
```

The type names belong to the program's own kit package.

| Field | Type | What it is for | Allowed values |
|---|---|---|---|
| `Name` | string | the word a person types | unique among commands |
| `Order` | integer | the command's place in the program's command table | unique; a command the table does not name takes a high number such as 900 and sorts by name |
| `Context` | enum | where the command may run | the program's list, for example `anywhere` and `project` |
| `Ends` | enum | what the command's last screen is | the program's list, for example `listing` (it reports), `plan` (it shows what it would do and waits for `--apply`) |
| `Summary` | string | one line of the command list and the root help | one line |
| `Examples` | two `Example` values | a line to type and what it does | exactly two |
| `Exits` | list of words | the closing words the command may end on, each tied to an exit code | the program's closing words |
| `JSONKind` | string | the name of the document `--json` prints | unique per document shape |
| `Menu` | struct | which screen leads with the command (`Lead`) and at what `Rank` | the program's screens |

`kit.Session` is what a command is given to do its work: the terminal, the settings and the ports it needs, passed in rather than reached for as globals. `kit.Package` is the pair `{Row, New}` that the join lists for one command. `Example` is a pair of strings, `{line, does}`. A row in Go is type-checked and sits next to the code.

We suggest one test over the registry, run with the program's ordinary tests, that names the entry at fault for a missing summary, a count of examples other than two, an order used twice, a name both built and planned or neither, and a verb outside the shared list and the program's own domain verbs.

## Advice: a command not built yet

A command that is decided and not built has no code to carry a row, so it can be a file of the `planned/` folder:

```yaml
name: waive
order: 43
context: project
ends: plan
summary: Waive a rule for a path, with a reason and an end date
examples:
  - {line: "tool waive <id>", does: show the plan}
  - {line: "tool waive <id> --apply", does: carry it out}
writes: [.tool/waivers.yaml]
exits: [done, declined]
json: plan
```

The values of `context`, `ends`, `exits` and `json` are the same words as in the Go row, written as text; `json: plan` says the command prints a plan document. Building the command deletes its file and adds its package in the same change. A command generator can turn the one shape into the other, so the two do not drift.

## Advice: the generated join

The root holds no list of commands. A generator reads the folders under `internal/cli/cmd/`, sorts them by name, and writes the join:

```go
// Code generated by the repository's gen tool from internal/cli/cmd; DO NOT EDIT.
package root

import (
	"example.com/tool/internal/cli/cmd/check"
	"example.com/tool/internal/cli/cmd/status"
	"example.com/tool/internal/cli/kit"
)

var built = []kit.Package{
	{Row: check.Row, New: check.New},
	{Row: status.Row, New: status.New},
}
```

The generator writes one import and one `{Row, New}` line for each subfolder, so the same folders give the same file. It does not read the rows. A folder that does not export both `Row` and `New` is still named in the file, so the compiler refuses it and the builder sees what is missing. It helps when a folder with no Go files is an error the generator reports by name, and when no flag changes the output, so a rebase conflict in the file is settled by running it again. The root builds the registry from `built` and the `planned/` folder, and the command tree from `built`.

A hand-written join conflicts whenever two changes add neighbouring lines, and each conflict costs a rebase, a rerun of the checks and often a new review. A generated join conflicts the same way as text, but the fix takes no judgement: run the generator and take the output. It helps when a landing step does that itself for paths a generator owns, and sends anything hand-written back.

Self-registration through blank imports would remove the file too. It makes the command set depend on import side effects and lets any package register, which a generated join avoids.

## Advice: what is generated and what holds it

| Output | From | Written by | Held by |
|---|---|---|---|
| the join in `internal/cli/root/` | the folders of `internal/cli/cmd/` | the gen tool's commands step | `gen --check`, the compiler |
| the command document, the command tree file, the README table | the joined registry | the docs generator | `gen --check` |
| the root help (`docs/help.txt`) | the joined registry | the docs generator | `gen --check`, and a journey that compares the binary to it |
| the layer table's document and the linter's import rows | `layers.yaml` | the layers generator | `gen --check`, the layer tests |
| the surface document | code and per-package marks | the surface generator | `gen --check` |
| the landing check's closure list | the package graph | the gate's judge step | the gate |
| the agent index block | front matter of the per-area notes | the agents generator | `gen --check` |

The architecture guide has the wider question of which files in a whole repository every feature edits, and the gates guide has what happens when two changes meet in a generated file. Documents generated and not committed are an alternative; we suggest committing and checking them when a person reads the file in review or an outside reader cites it.

## Advice: protection per feature

This section assumes a protected-path list, kept in the repository, of files that can weaken a check (test oracles, goldens, the gate's own code), where a change to a listed file needs a stored verdict from a reviewer who did not write the change. A project without that can skip the section.

A golden is a test oracle, so it is worth protecting. A list that names a whole `testdata/` folder buys one verdict for everything in it, and every new feature buys it again. With a pattern such as `internal/cli/cmd/*/testdata/`, a verdict covers one command's goldens, and when a rebase leaves those files byte-identical the verdict stays valid. The list's grammar gains one case, a `*` that stands for one path segment, and the list's schema test gets one more case.

The root help can then stop being protected: it is a generated output of a protected generator, checked by the per-command goldens. It also helps to retire goldens that list every command, since `gen --check` holds the same facts.

## Advice: what the layout costs

- **One glance at every command is lost.** The generated command document and root help give it back.
- **The command table's order is no longer a visible list.** `Order` in each row, a test that the numbers are unique and a generated table give it back.
- **More packages and more lint time.** About one small package per family. The root's fan-out rises once, because the join imports them all, and the measure's answers file takes that one answer.
- **Generated files still conflict as text.** The generator resolves it.
- **The root help is derived text.** A wrong summary shows in the help document's diff, so it is still read.
- **Two shapes for one thing.** A `planned/` file and a Go row describe the same command; the registry checks both.
- **A weaker ratchet where a chain was.** A digest chain of surface changes becomes one note per change.
- **A big move, once.** Moving a table into `planned/` files and goldens into folders is a large mechanical diff; `gen --check` with identical rendered output is the proof.

## Advice: adding a command

1. Pick the family. A new verb of an existing family is a new file in its package; a new family is a new folder under `internal/cli/cmd/`.
2. If the command has a file in `planned/`, delete it in this change.
3. Write the row next to the command: name, order, summary, two examples, exit words, JSON kind, files written, menu place. Write `New`, which draws through the terminal port.
4. Write the command's tests and goldens in the package's `testdata/`, and its journey goldens in `internal/journeys/testdata/<command>/`. Read the goldens before keeping them.
5. Run the generator, and commit its outputs with the command.
6. Run the checks. A new package takes a line in the layer table when no folder pattern covers it.
7. On a rebase conflict in a generated file, run the generator and take the result.

A change that touches a file outside the command's folder, the `planned/` folder and the generated outputs shows that something still has a shared owner; we suggest raising it rather than editing the shared file.

## Advice: the development cycle

It helps to give a command line program its language's usual commit and push checks, and a tools step that lets a fresh clone build. One that draws screens gains from one expected output for each screen at 80 columns, with narrower widths held to properties. One that writes a user's files gains from a short crash run at push or at landing and a long one at release, and a parser of outside input from a fuzz target with its seeds checked in. The tests guide says more about when each check runs.

## Advice: words used here

- **Golden:** a file holding the exact output a command printed when a person last read and accepted it.
- **Journey:** a test that runs the built program as a user would and compares what it prints.
- **Plan screen:** the answer of a command that changes something: it shows what it would do and writes nothing until it is run again with the apply flag.
- **Terminal port:** the one interface through which commands draw to the terminal, so a fake can stand in for it in tests.
- **Port:** an interface to something outside the program, with an adapter for each real thing and a fake for tests.
- **`gen --check`:** the check that runs every generator in memory and fails when a committed generated file differs from what it would write.
- **Stored verdict:** a record, kept in the repository, that an independent reviewer read a protected file at one exact content and accepted it.
- **Closure list, judge step:** where the landing check is itself a program, its closure list names the files that program is built from, and the judge step writes the list.
- **Measure's answers file:** a file of accepted answers to a size or fan-out measure, so a deliberate rise is recorded once.
- **Command table:** the program's own numbered list of its commands, the source of `Order`.
