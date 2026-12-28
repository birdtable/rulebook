# rulebook-checks

The program that runs the rulebook's own `check(input)` checkers over a project, as a step of the project's CI.
gragas never starts it.

    node node_modules/<package>/checkers/rulebook-checks/run.mjs \
      --config .gragas/presets/rulebook-checks/checks.json --table sha256:<digest of the release's checkers.jsonl>

gragas prints this line and looks for it in CI. The step stands after a green `gragas check --ci` in the same job.

## What it does

1. It holds the installed release's `checkers.jsonl` to `--table`, and each check's folder to its row there.
2. It passes over a check whose publisher `.gragas/pin.json` does not name.
3. It reads the files of the commit that is checked out: the path and sha256 of each, and its text where it is
   UTF-8 text of at most 32 MiB. A link is given as the words it holds. The config, `.gragas/pin.json` and, where
   there is one, `.gragas/waivers.jsonl` have to be among those files, so that one an earlier step wrote, or an
   ignored one, does not count.
4. It writes the very bytes it compared, and what it read, into a new private folder, and starts each check in a
   process of its own there, one after another.
5. It weighs each finding by the entry's config and the project's waivers, as the next part says.

## What makes a finding red

An entry of the config holds four members of this program's, beside the options of its check. All four have to be
there, and no check is given one:

| Member | What it holds |
|---|---|
| `rules` | the ids of the rules the entry stands for, one at least |
| `level` | `error`, `warning` or `info` |
| `files` | globs: the entry holds in these files alone. Empty is everywhere |
| `exempt` | globs: the entry does not hold in these files |

A glob has `*`, `?` and, as a whole step, `**`. It reaches a file by the file's own path or by that of the folder
that holds it. Each finding is asked, in this order:

1. Does its path stay inside the project? One that leaves it is red, whatever the rest says.
2. Do `files` and `exempt` leave it out? Then it is counted as outside, and is not red.
3. Has each of the entry's `rules` a waiver in `.gragas/waivers.jsonl` that holds for it? Then it is printed as
   waived. A waiver holds while its state is `active`, up to and on the day of its expiry (UTC), for its own rule, at
   its path: that file, a folder above it, or a pattern that matches it. `.` and `**` take in the whole project.
4. Is the `level` `warning` or `info`? Then it is printed, and is not red.

An entry that could not be judged is lifted by no waiver, no `files` and no `exempt`. Its `level` counts only where
the check itself ran to its end and says so. A check that broke, gave no answer or was not let in is red at any level.

Waivers are read from `.gragas/waivers.jsonl` and from no other place. That file is read whole or not at all: one line
that can't be read ends the run. This is stricter than `gragas check`: each line is one JSON object with no space
outside its strings, each member once, no escape JSON can do without, and an LF at its end, which is how gragas
writes it.

gragas holds the same questions to the same rows, in `internal/pathglob/pathglob_test.go`, and in
`waiver_covers_test.go` and `applies_test.go` under `internal/core/project/`. A row that changes there changes in
`test/rules.test.mjs` here.

## With which rights

| It needs | What holds it to that |
|---|---|
| To read the config, the pin, the release and the commit's tracked files (the runner) | Our word. A check gets the files as input. |
| git, Node and one private temporary folder outside the project (the runner) | Our word. git comes from an absolute folder of `PATH` outside the project. |
| No other file, no write, no other program (a check) | Node, **against a slip only**: `node:fs` reads the private folder alone, and starting a program is refused. |
| No network (a check) | **Nothing. Only our word.** |
| No login (a check) | Its process gets no variable of the step. `.git/config`, where a checkout may leave a token, is outside the folder it may read. Against a slip only, as above. |

**This is no sandbox.** Node calls `--permission` a seat belt that does not stop code that means harm
([Node 24.23.0, Permissions](https://nodejs.org/docs/v24.23.0/api/permissions.html)). That page names what is not
held:

- Modules other than `node:fs` may reach files, `node:sqlite` by name. So "no other file, no write" holds against a
  slip, not against code that means harm.
- A check can signal the runner, which has no switches on, and make it open its debugger. With the network open,
  that is a way to the runner's own rights: the disk, `.git/config` and the variables the step began with. So "no
  login" holds against a slip only.
- A link inside an allowed folder is followed out of it, and a descriptor that is already open is not held. So the
  private folder holds plain files the runner wrote, a check's folder with a link in it is refused, and a check's
  process is given one descriptor, the one it answers by.

A hostile check could still get out, and send off the project's source or a token of the job. Against that stand
the publisher's yes, the digests, and a job with nothing to take. So give the job no secret and `contents: read`
alone, check out with `persist-credentials: false`, let no step follow this one in its job, and save no cache
there.

## What it says

| Output | Exit code |
|---|---|
| the counts, and the commit that was judged | 0 |
| `waived <check>/<entry> <path>:<line> by <waiver> until <day>` | 0 |
| `outside <check>/<entry>: <how many findings>` | 0 |
| `warning <check>/<entry> <path>:<line> <message>`, and the same with `info` | 0 |
| `warning <check>/<entry> not judged: <reason>`, and the same with `info` | 0 |
| `finding <check>/<entry> <path>:<line> <message>` | 1 |
| `expired <check>/<entry> <path>:<line> was waived by <waiver> until <day>`, after a finding | the finding's |
| `not judged <check>/<entry> <reason>` | 1 |
| `nothing was judged: <reason>` | 2 |

A rule is red in this step, by the exit code. 0 is that nothing red was found: the counts say how many findings were
listed, waived or outside. "Not judged" is red as well: the reason says what is missing. 2 is that the run could not
be made: a bad line, config, pin or waivers file, another table, a tree that is not the commit's, a Node without
`--permission`, or Node options set on the step. Of a waiver only its id and its day are printed.

A check that does not load, throws, ends its process, never settles, is ended by a signal, answers in another form,
takes over 120 seconds or answers more than 16 MiB leaves **its own** entries not judged. The other checks still
run, and each one's findings are printed when it ends. What a check prints by itself is dropped.

`gragas explain rulebook-checks <check>/<entry>` says which rule an entry stands for.

Line ends and control characters in what a check or a path says are written as `\u{..}`, and no such text begins a
line. The project's names list is not applied to this output.

`--worktree` judges the files as they are now, for use on your own machine, and reads a config, a pin or a waivers
file that git does not track. The last line then says so. A CI line that holds it is not the line gragas asks for.

## What it does not hold

- **The digest does not hold this program itself.** `gragas check` does, which compares every installed file of the
  release with the lock. That is why it stands before this step.
- **This program does not see that the config was changed.** A lowered `level`, an entry taken out, a wider `exempt`
  or narrower `files` is found by `gragas check --ci` before this step in the same job, and by nothing here.
- **gragas does not see whether the step ran.** Make it a required check in the repository's settings.
- A pull request can change the pin, the config and the CI line together. Only review of those files holds that.
- A checkout that changes bytes, by line ends or large-file storage, is not the commit's, and ends the run.
- What lies in a submodule is not read. A submodule is listed with no text.
- Nothing is compared with an older commit, no file the CI made is read, and no place of the project is filled. An
  entry that needs one of these is "not judged", and says which.
