# cli-driver

Runs a built command-line program the way a rule asks about it, and records what happened. It judges nothing: a judge
reads the record. No released gragas judges this run yet.

```
cli-driver apply --case <case.json> --program <path of the built program> --out .gragas/runs/<name>
```

It is run in the project's CI on Linux, from the project's repository, before `gragas check`. It reads the id of HEAD's
tree from git. It exits 0 when the case is recorded and 2 when it is not, with the reason on stderr, also
when an interrupt or SIGTERM ends it. A program that breaks a rule is recorded too, and the driver exits 0.

## The seven steps

For cli.commands.2, "a command is safe to run twice", the driver makes a new folder and runs these in it, one after
the other:

| Step | What is run |
|---|---|
| 1, 3, 5, 7 | the listing: `find . -type f -exec sha256sum {} +` |
| 2 | the case's command, plain |
| 4, 6 | the case's command with `--apply` at its end |

- The command starts in the folder `work`, and its home, configuration, cache, data, state, runtime and temp folders
  are the folders beside it. The listing is made one folder up, so it holds the files of them all.
- The command is given `PATH` and the few other variables go-testkit keeps, the names of those folders, and the `env`
  of the case. `CI`, `COLUMNS`, `CLICOLOR_FORCE`, `NO_COLOR` and `TERM` are not set unless the case sets them.
- Every step goes through pipes, with an empty stdin.

A command that ends with another exit than 0 is recorded with that exit. So is a first `--apply` that changes nothing:
it shows nothing about the second one, and a judge has to call it not checked.

## The record

The folder `--out` names holds `run.json`, a recorded run of format 2 with the seven commands, and beside it what each
one wrote: `1.out` and `1.err` to `7.out` and `7.err`. A listing stands there as `find` gave it, unsorted. The folder's
name is 1 to 64 small letters, digits and hyphens, and it must be empty or not there yet. `run.json` is written last
and moved in whole, so a run that broke off has none.

Nothing is recorded when

- a step reaches the deadline, or ends with no exit code
- a listing fails, for example at a file nobody can read
- an output is over 16 MiB, `run.json` is over 1 MiB, or all of them are over 64 MiB together

## The case file

JSON with a closed list of keys, all of them needed but `args` and `env`:

| Key | What it holds |
|---|---|
| `format` | `1` |
| `tool`, `version` | the program's name and version, as the record gives them |
| `args` | the command, at most 63 texts, with none of `--apply`, `--yes`, `--confirm` and `--explain` |
| `env` | any of `NO_COLOR` `"1"`, `CI` `"1"`, `CLICOLOR_FORCE` `"1"`, `TERM` `"dumb"` or `"xterm"`, `COLUMNS` `"1"` to `"65535"` |
| `seconds` | the deadline of each step, 1 to 3600 |

A case has no step that prepares the folder, so a command that needs something there first cannot be one yet.

## What it does not see

- a link that was made, changed or removed, and a pipe or a socket: the listing is of files alone
- an empty folder that was made or removed
- a change of a file's mode, owner or time
- a write outside the folder
- a write that a process the command left running would have made later: go-testkit ends the command's process group
  when the command ends
- a write by a process that left that group and outlived the command, where it comes after the last listing
