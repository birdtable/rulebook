# rulebook-checks

The program that runs the rulebook's own `check(input)` checkers over a project, as a step of the project's CI.
gragas never starts it.

The program is read from the release's package, so the project installs that package with its package manager, whatever
its language: a Go project too, which then has a `package.json` for it. The command, with the release's commit, is on
the [ESLint page](../../docs/tools/eslint.md#the-release-itself).

    node node_modules/<package>/checkers/rulebook-checks/run.mjs \
      --config .gragas/presets/rulebook-checks/checks.json --table sha256:<digest of the release's checkers.jsonl>

gragas prints this line and looks for it in CI. The step stands after a green `gragas check --ci` in the same job.

A check that compares with the merge base, such as one of a count that may not rise, needs two things more: the whole
history (`fetch-depth: 0` on the checkout step), and on this step `GRAGAS_BASE_REF`, the branch this one merges into,
such as `origin/main`. Without them the run says why there is no merge base, and such a check is "not judged". A name
that stands for more than one ref, such as a tag's and a branch's, ends the run with 2: write the ref in full, such as
`refs/remotes/origin/main`.

## What it does

1. It holds the installed release's `checkers.jsonl` to `--table`, and each check's folder to its row there.
2. It passes over a check whose publisher `.gragas/pin.json` does not name.
3. It reads the files of the commit that is checked out: the path and sha256 of each, and its text where it is
   UTF-8 text of at most 32 MiB. A link is given as the words it holds. The config and `.gragas/pin.json` have to be
   among those files, so that one an earlier step wrote, or an ignored one, does not count.
4. It writes the very bytes it compared, and what it read, into a new private folder, and starts each check in a
   process of its own there, one after another.
5. It reads the files of the merge base from git's objects, never from the disk, and what each entry held in the
   config there. A check gets both beside the files of now.
6. It reads each made file an entry names, from the disk, as the part on made files says.
7. It weighs each finding by the entry's config and the `skip` of the project's pin, as the next part says.

## The commit a check is given

A check is given `commit`, the full id the runner read for HEAD: the one its last line prints. No option, variable
or config sets it. A report that names the commit it is of has to hold this one, the id of the checkout the checks run
on. In a pull request's run that is GitHub's merge commit, not the branch's last one. With `--worktree` there is none,
and a check that needs it answers that it did not judge.

An example pair can't name a commit that is made while it runs, so whatever runs the pairs gives every check the one
made-up id `PAIR_COMMIT` of `rules.mjs`, and a pair's report names that one.

## What makes a finding red

An entry of the config holds four members of this program's, beside the options of its check. All four have to be
there, and no check is given one:

| Member | What it holds |
|---|---|
| `rules` | the ids of the rules the entry stands for, one at least |
| `level` | `error`, `warning` or `info` |
| `files` | globs: the entry holds in these files alone. Empty is everywhere |
| `exempt` | globs: the entry does not hold in these files |

An entry may hold `places` too: by name, where the project keeps what the check reads. A place is a text, a list of
texts, or such lists by group. The check is given it as it stands.

## What an entry is about

An entry may hold `about`: globs of the tracked files that give it something to judge, such as `["**/package.json"]`.
Where no tracked file matches one, the entry is not asked: a line names it and its rules as not judged, the last
counts add how many were not here, and the exit code stays. It is never a pass. Where one matches, all is as without
`about`. The runner reads it from the files git tracks, and no check is given it. An entry whose subject no path shows
holds none.

## Made files

What a tool of the CI wrote, such as a report, is a made file. An entry names it in `made`, by name one path
inside the project, which ends in `/` for a folder: `"made": {"report": "out/report.json"}`. A step before this
one writes it. `made_by` says to people what writes it, and no check is given it. An entry may name any untracked
file in the project's folder, and what the check says of it is printed, so no earlier step may leave a secret there.

The check is given each by its name as `{"path", "sha256", "bytes", "text"}`, and a folder as
`{"path", "files": [...]}` with every file below it. `bytes` is the size. `text` is `null` where the file is no
UTF-8 text or larger than 32 MiB. A made file is never among `files`, and the config and the pin are read before any.

An entry is not judged, and its check is not asked for it, where a made file or folder is not there, is a link or
lies behind one, holds anything but plain files and folders, changed while it was read, or is one git tracks: by
its own path, by one above it or one below it, in the commit or in the index, and also under another case. Each is
read once. More than 200,000 made files or 512 MiB of their text, all entries together, ends the run with 2.

A glob has `*`, `?` and, as a whole step, `**`. It reaches a file by the file's own path or by that of the folder
that holds it. Each finding is asked, in this order:

1. Does its path stay inside the project? One that leaves it is red, whatever the rest says.
2. Do `files` and `exempt` leave it out? Then it is counted as outside, and is not red.
3. Has each of the entry's `rules` a line of `skip` in `.gragas/pin.json` that holds for it? Then it is printed as
   skipped. A line holds for its own `rule`, up to and on the day in `until` (UTC), or for as long as it stands where
   it has none, in what `in` names: a file, or a folder and all below it. It takes no patterns. Without `in` it holds
   in the whole project.
4. Is the `level` `warning` or `info`? Then it is printed, and is not red.

**A strict finding asks more of a line.** Such a finding is about a file that runs a check or says what one holds. Only
a line with `until` whose `in` names that very file excuses it: a folder above it does not. Which parts of a check are
strict stands in `rules.mjs`, and a part that is not listed there is strict.

An entry that could not be judged is lifted by no line of `skip`, no `files` and no `exempt`. Its `level` counts only
where the check itself ran to its end and says so. A check that broke, gave no answer or was not let in is red at any
level.

A line of `skip` that names a `tag` or a `subject` in place of a `rule` is read, and clears nothing here.

The runner does not read the pin's `level`: a finding weighs what the entry's `level` says, whether the pin sets the
rule lower or higher. It takes the other members gragas takes (`change`, `same`, `prefer`, `require`,
`not_our_renderings`, `own`, `name`, `private`) and leaves them to `gragas check`.

Exceptions are read from the pin and from no other place. The pin is read whole or not at all: a line of `skip` that
can't be read, a member given twice or one that is not known ends the run. A line names its rule by the id the config
holds: one that names it by an alias excuses nothing here. A `.gragas/waivers.jsonl` or `.gragas/waivers.yaml` ends the
run too, tracked or not, since nothing in it would count.

gragas holds the same questions to the same rows, in `internal/pathglob/pathglob_test.go`, and in
`skip_covers_test.go`, `pin_skip_refusals_test.go` and `applies_test.go` under `internal/core/project/`. A row that
changes there changes in `test/rules.test.mjs` here.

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
| `skipped <check>/<entry> <path>:<line> by skip <n> until <day>`, or `by skip <n>, no last day` | 0 |
| `outside <check>/<entry>: <how many findings>` | 0 |
| `warning <check>/<entry> <path>:<line> <message>`, and the same with `info` | 0 |
| `warning <check>/<entry> not judged: <reason>`, and the same with `info` | 0 |
| `note <check>/<entry> <message>`: what a check says that is no finding. It moves no count and clears nothing | the run's |
| `no merge base, so nothing was compared with one: <reason>` | the run's |
| `the merge base of <ref> and HEAD is HEAD itself, so there is no change to compare` | the run's |
| `the merge base has no <config>, and no <pin> that names a publisher of checks: the project had no checks there` | the run's |
| `what the entries held at the merge base is not known: <reason>` | the run's |
| `finding <check>/<entry> <path>:<line> <message>` | 1 |
| `expired <check>/<entry> <path>:<line> was skipped by skip <n> until <day>`, after a finding | the finding's |
| `kept <check>/<entry> <path>:<line> skip <n> does not excuse it: <what to write>`, after a strict finding | the finding's |
| `not judged <check>/<entry> <reason>` | 1 |
| `nothing was judged: <reason>` | 2 |

A rule is red in this step, by the exit code. 0 is that nothing red was found: the counts say how many findings were
listed, skipped or outside. "Not judged" is red as well: the reason says what is missing. 2 is that the run could not
be made: a bad line, config or pin, a `GRAGAS_BASE_REF` that is not the name of one revision, a waivers file, another
table, a tree that is not the commit's, a Node without `--permission`, or Node options set on the step. Of a line of
`skip` only its place in the list, from 1, and its day are printed.

A check that does not load, throws, ends its process, never settles, is ended by a signal, answers in another form,
takes over 120 seconds or answers more than 16 MiB leaves **its own** entries not judged. The other checks still
run, and each one's findings are printed when it ends. What a check prints by itself is dropped.

`gragas explain rulebook-checks <check>/<entry>` says which rule an entry stands for.

Line ends and control characters in what a check or a path says are written as `\u{..}`, and no such text begins a
line. The project's names list is not applied to this output.

`--worktree` judges the files as they are now, for use on your own machine, and reads a config or a pin that git does
not track. The last line then says so. A CI line that holds it is not the line gragas asks for.

## What it does not hold

- **The digest does not hold this program itself.** `gragas check` does, which compares every installed file of the
  release with the lock. That is why it stands before this step.
- **This program does not see that the config was changed.** A lowered `level`, an entry taken out, a wider `exempt`
  or narrower `files` is found by `gragas check --ci` before this step in the same job, and by nothing here.
- **gragas does not see whether the step ran.** Make it a required check in the repository's settings.
- A pull request can change the pin, the config and the CI line together. Only review of those files holds that.
- A checkout that changes bytes, by line ends or large-file storage, is not the commit's, and ends the run.
- What lies in a submodule is not read. A submodule is listed with no text.
- **A first adoption is told by three signs.** The merge base has no `.gragas/pin.json` that names a publisher of
  checks or can't be read, no file of the config's own name in any folder, and the change takes away no file with the
  config's ending. A config that was moved in another way is taken for a new one, and its checks then have nothing to
  compare with.
- A project that is not at the top of its repository has no merge base here, so a check that compares is "not judged".
- **A made file is in no commit.** The runner reads what is at its path when it runs, and cannot say which step
  wrote it, from which files or whether it was written for this run. The digest it hands on is of what it read.

## The pairs of the rulebook's bindings

`gragas prove` runs no pair of this tool, so `test/pairs-run.mjs` does. For each binding it asks the check for the
binding's entry, with its options, over each side of its pair. A side with `before/` and `after/` is judged on
`after/` with `before/` as the merge base. A place the binding's `fills` names takes its `example` from
`rulebook/places.jsonl` or a rule folder's `place.json`, a made file is the file of the side at the path the options
name, and every check is given
2026-06-01 as the day. A good side has no finding and nothing not judged; each bad side has a finding at
`pair_path`. It prints one line a pair, `ran` or `red` with why, and ends with 1 where a line is red.

With a rule's folder as its argument it runs that folder's `binding.json` over its `pairs/`. A new place is one row in
the `place.json` of the one folder that writes it, until the rulebook takes it.
