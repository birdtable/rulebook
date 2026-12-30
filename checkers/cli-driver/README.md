# cli-driver

Runs a built command-line program the way a rule asks about it, and records what happened. It judges nothing: a judge
reads the record. No released gragas judges this run yet.

```
cli-driver apply --case <case.json> --program <path of the built program> --out .gragas/runs/<name>
```

It is run in the project's CI on Linux, from the project's repository, before `gragas check`. It reads the id of HEAD's
tree from git, and does not check that the program was built from that tree: the working tree may have changed. It exits 0 when the case is recorded and 2 when it is not, with the reason on stderr, also
when an interrupt or SIGTERM ends it. A program that breaks a rule is recorded too, and the driver exits 0.

## The seven steps

A case that names no `steps` is run so. For cli.commands.2, "a command is safe to run twice", the driver makes a new folder, writes the case's `files` into it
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
- Every step goes through pipes, with an empty stdin.

A command that ends with another exit than 0 is recorded with that exit. So is a first `--apply` that changes nothing:
it shows nothing about the second one, and a judge has to call it not checked.

## The other sequences

A case names one of these as its `steps`, and the driver runs that judge's commands, one for one. `<command>` is the
case's `args`, `<name>` its `name`. `cat` and `stat` are GNU's and start in `work`; where those names are another
program's, as on Ubuntu 26.04, GNU's are taken as `gnucat` and `gnustat`.

| `steps` | What is run, in order |
|---|---|
| `confirm-by-name` | listing; `<command> --apply --yes`; listing; `<command> --apply --confirm <name>`; listing |
| `done-twice` | `<command> --apply`; `<command> --apply` |
| `explain-only` | listing; `<command> --explain --apply`; listing |
| `unknown-key` | `cat <name>`; `<command>` |
| `unread-config` | `stat -c '%F %n' <name>`; `<command>`; the same `stat`; `<command>` |
| `writable-config` | `stat -c '%a %n' <name>`; `<command>`; the same `stat`; `<command>` |
| `asks-for-yes` | `<command> --apply`; `<command> --apply --yes` |

Two of them change the config file before their third step: `unread-config` makes a folder where the file would be,
which nobody can read, root too, and `writable-config` lets its group and others write it.

## The record

The folder `--out` names holds `run.json`, a recorded run of format 2 with the sequence's commands, and beside it what
each one wrote: `1.out` and `1.err`, and on to the last step's. A listing stands there as `find` gave it, unsorted. The folder's
name is 1 to 64 small letters, digits and hyphens, and it must be empty or not there yet. `run.json` is written last
and moved in whole, so a run that broke off has none.

Nothing is recorded when

- a step reaches the deadline, or ends with no exit code
- a step may have left a process running when it exited, or a process that left its tree still holds its output: what
  such a process would have written is in no listing. Let the command wait for what it starts, then run the driver
  again. In a container, start it with an init that reaps (`docker run --init`)
- a listing fails, for example at a file nobody can read
- an output is over 16 MiB, `run.json` is over 1 MiB, or all of them are over 64 MiB together
- the driver's own folder couldn't be removed

A run made by hand, or by another driver, is not held to this, and the judge can't tell from the record.

The judge refuses more than the driver does. The driver records both of these and exits 0:

- a stream of step 2, 4 or 6 that is over 1 MiB
- a listing with a line `sha256sum` had to escape, for a newline or a backslash in a file's name

## The case file

JSON with a closed list of keys, all of them needed but `args`, `env`, `files`, `steps` and `name`:

| Key | What it holds |
|---|---|
| `format` | `1` |
| `tool`, `version` | the program's name and version, as the record gives them |
| `args` | the command, at most 63 texts, with none of `--apply`, `--yes`, `--confirm` and `--explain`; at most 61 for `confirm-by-name` and 62 for `explain-only` and `asks-for-yes` |
| `env` | any of `NO_COLOR` `"1"`, `CI` `"1"`, `CLICOLOR_FORCE` `"1"`, `TERM` `"dumb"` or `"xterm"`, `COLUMNS` `"1"` to `"65535"` |
| `seconds` | the deadline of each step, 1 to 3600 |
| `files` | at most 32 files to start with, each a `path`, a `content` and a `mode` |
| `steps` | one of the sequences above; absent for the seven steps |
| `name` | for `confirm-by-name` the name that confirms; for the three config sequences the file's path from `work`, such as `../config/shelf/config`. For `unread-config` it is no file of the case, for the other two it is one |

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

`testdata/cases` holds, for each of twenty-eight rules, a case whose command keeps the rule and one whose command breaks it,
each in the part such a run can show.

## What it does not see

- a link that was made, changed or removed, and a pipe or a socket: the listing is of files alone
- an empty folder that was made or removed
- a change of a file's mode, owner or time
- a write outside the folder
- a write by a process that left the command's tree: go-proc ends the command's tree when the command ends; a process
  that had left it by a session or group of its own is neither ended nor seen, unless it holds the command's output,
  and then there is no record
