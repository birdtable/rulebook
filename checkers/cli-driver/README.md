# cli-driver

Runs a built command-line program the way a rule asks about it, and records what happened. It judges nothing: a judge
reads the record. No released gragas judges this run yet.

```
cli-driver apply --case <case.json> --program <path of the built program> --out .gragas/runs/<name>
```

It is run in the project's CI on Linux, from the project's repository, before `gragas check`. It reads the id of HEAD's
tree from git, and does not check that the program was built from that tree: the working tree may have changed. It exits 0 when the case is recorded and 2 when it is not, with the reason on stderr, also
when an interrupt, SIGTERM or a hangup ends it. A program that breaks a rule is recorded too, and the driver exits 0.

## The seven steps

For cli.commands.2, "a command is safe to run twice", the driver makes a new folder, writes the case's `files` into it
and runs these in it, one after the other:

| Step | What is run |
|---|---|
| 1, 3, 5, 7 | the listing: `find . -type f -exec sha256sum {} +` |
| 2 | the case's command, plain |
| 4, 6 | the case's command with `--apply` at its end |

- The command starts in the folder `work`, and its home, configuration, cache, data, state, runtime and temp folders
  are the folders beside it. The listing is made one folder up, so it holds the files of them all.
- The command is given the driver's `PATH`, the variables that name those folders, the `env` of the case, and nothing
  else: `LANG` is never set, and `CI`, `COLUMNS`, `CLICOLOR_FORCE`, `NO_COLOR` and `TERM` only where the case sets
  them. `find` is given `PATH` alone.
- A listing goes through pipes, with an empty stdin, and so do steps 2, 4 and 6 unless the case has a `terminal`.

A command that ends with another exit than 0 is recorded with that exit. So is a first `--apply` that changes nothing:
it shows nothing about the second one, and a judge has to call it not checked.

## At a terminal

With `terminal` in the case, steps 2, 4 and 6 run with stdin, stdout and stderr all at a terminal of that size, and the
answers are typed there. The case sets `TERM`.

- What the command wrote is one stream, as the terminal gave it: stdout and stderr in the order they arrived, a newline
  as `\r\n`, and what was typed echoed unless the command turns echo off.
- The command has a session of its own with no controlling terminal, so `/dev/tty` does not open, as in a piped step.
- The command's process group is killed when the command ends, and nothing says whether a process was left in it: the
  run is recorded, also when that process held the terminal. What it would still have written is in no listing and not
  on the screen. So a run at a terminal says nothing of a command that leaves work behind, and no rule that reads the
  listings (cli.commands.2, cli.commands.4) is to be judged by one.

Each answer is typed once its `await` has been written, in their order:

```json
"terminal": {"cols": 80, "rows": 24, "answers": [{"await": "name of the note? ", "send": "a\r"}]}
```

## The record

The folder `--out` names holds `run.json`, a recorded run of format 2 with the seven commands, and beside it what each
one wrote: `1.out` and `1.err` to `7.out` and `7.err`. A step at a terminal has no `.err`, and its command says
`terminal`: its `cols`, `rows` and `streams`. A listing stands there as `find` gave it, unsorted. The folder's
name is 1 to 64 small letters, digits and hyphens, and it must be empty or not there yet. `run.json` is written last
and moved in whole, so a run that broke off has none.

Nothing is recorded when

- a step reaches the deadline, or ends with no exit code
- at a terminal, the command ends before a prompt it was to answer, or a process that left its group still holds the
  terminal
- a piped step may have left a process running when it exited, or a process that left its tree still holds its output:
  what such a process would have written is in no listing. Let the command wait for what it starts, then run the driver
  again. In a container, start it with an init that reaps (`docker run --init`)
- a listing fails, for example at a file nobody can read
- an output is over 16 MiB, `run.json` is over 1 MiB, or all of them are over 64 MiB together
- the driver's own folder couldn't be removed

A run made by hand, or by another driver, is not held to this, and the judge can't tell from the record.

The judge refuses more than the driver does. The driver records both of these and exits 0:

- a stream of step 2, 4 or 6 that is over 1 MiB
- a listing with a line `sha256sum` had to escape, for a newline or a backslash in a file's name

## The case file

JSON with a closed list of keys, all of them needed but `args`, `env`, `files` and `terminal`:

| Key | What it holds |
|---|---|
| `format` | `1` |
| `tool`, `version` | the program's name and version, as the record gives them |
| `args` | the command, at most 63 texts, with none of `--apply`, `--yes`, `--confirm` and `--explain` |
| `env` | any of `NO_COLOR` `"1"`, `CI` `"1"`, `CLICOLOR_FORCE` `"1"`, `TERM` `"dumb"` or `"xterm"`, `COLUMNS` `"1"` to `"65535"` |
| `seconds` | the deadline of each step, 1 to 3600 |
| `files` | at most 32 files to start with, each a `path`, a `content` and a `mode` |
| `terminal` | `cols` and `rows`, each 1 to 65535, and at most 16 `answers`, each an `await` and a `send` of 1 byte to 1 KiB |

Each file of `files` is written before the first step:

```json
"files": [{"path": "config/shelf/config.toml", "content": "colour = \"never\"\n", "mode": "666"}]
```

- `path` begins with `work`, `home`, `config`, `cache`, `data`, `state`, `runtime` or `temp`, has `/` between its names, and
  no `.` or `..`. The folders it needs are made.
- `content` is text of at most 64 KiB, empty when absent.
- `mode` is three octal digits, `600` when absent. A file that its owner cannot read is made readable for each
  listing and then given back the mode it had. A mode is no barrier to root, so a case about one is not run as root.
- The owner is the account that runs the driver. A case cannot give a file another one.

The record does not hold `files`: a listing shows each file's path and digest, and never its mode. What a case started
with is in the case file, in the tree the record names.

`testdata/cases` holds, for each of twenty-nine rules, a case whose command keeps the rule and one whose command breaks it,
each in the part such a run can show. A rule whose judge needs a terminal has cases at one too, `holds-<name>.json` and
`breaks-<name>.json`; cli.environment.5 has only the holding one, since its breaking run is the piped one.
The pair `columns` of cli.environment.2 is piped. cli.environment.4 has cases at a terminal alone, the holding one and a\nbreaking one each for an animation, a banner and a question. The breaking run of cli.commands.12 at a terminal waits and\noffers nothing, so it ends at the deadline: the driver records nothing and gives that as its reason.

## What it does not see

- a link that was made, changed or removed, and a pipe or a socket: the listing is of files alone
- an empty folder that was made or removed
- a change of a file's mode, owner or time
- a write outside the folder
- a write by a process that left the command's tree: go-proc ends the command's tree when the command ends; a process
  that had left it by a session or group of its own is neither ended nor seen, unless it holds the command's output,
  and then there is no record
