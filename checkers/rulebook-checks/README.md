# rulebook-checks

The program that runs the rulebook's own `check(input)` checkers over a project, as a step of the project's CI.
gragas never starts it.

    node node_modules/<package>/checkers/rulebook-checks/run.mjs \
      --config .gragas/presets/rulebook-checks/checks.json --table sha256:<digest of the release's checkers.jsonl>

gragas prints this line and looks for it in CI. The step stands after a green `gragas check` in the same job.

## What it does

1. It holds the installed release's `checkers.jsonl` to `--table`, and each check's folder to its row there.
2. It passes over a check whose publisher `.gragas/pin.json` does not name.
3. It reads the files of the commit that is checked out: the path and sha256 of each, and its text where it is
   UTF-8 text of at most 32 MiB. A link is given as the words it holds. The config and `.gragas/pin.json` have to be
   among those files, so that one an earlier step wrote, or an ignored one, does not count.
4. It writes the very bytes it compared, and what it read, into a new private folder, and starts each check in a
   process of its own there, one after another.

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
| `finding <check>/<entry> <path>:<line> <message>` | 1 |
| `not judged <check>/<entry> <reason>` | 1 |
| `nothing was judged: <reason>` | 2 |

A rule is red in this step, by the exit code. 0 is that every entry was judged and nothing was found. "Not judged"
is red as well: the reason says what is missing. 2 is that the run could not be made: a bad line, config or pin,
another table, a tree that is not the commit's, a Node without `--permission`, or Node options set on the step.

A check that does not load, throws, ends its process, never settles, is ended by a signal, answers in another form,
takes over 120 seconds or answers more than 16 MiB leaves **its own** entries not judged. The other checks still
run, and each one's findings are printed when it ends. What a check prints by itself is dropped.

`gragas explain rulebook-checks <check>/<entry>` says which rule an entry stands for.

Line ends and control characters in what a check or a path says are written as `\u{..}`, and no such text begins a
line. The project's names list is not applied to this output.

`--worktree` judges the files as they are now, for use on your own machine. The last line then says so. A CI line
that holds it is not the line gragas asks for.

## What it does not hold

- **The digest does not hold this program itself.** `gragas check` does, which compares every installed file of the
  release with the lock. That is why it stands before this step.
- **gragas does not see whether the step ran.** Make it a required check in the repository's settings.
- A pull request can change the pin, the config and the CI line together. Only review of those files holds that.
- A checkout that changes bytes, by line ends or large-file storage, is not the commit's, and ends the run.
- What lies in a submodule is not read. A submodule is listed with no text.
- Nothing is compared with an older commit, no file the CI made is read, and no place of the project is filled. An
  entry that needs one of these is "not judged", and says which.
