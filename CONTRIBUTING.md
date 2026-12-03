# Contributing

Thanks for helping. Issues and pull requests are both welcome.

## Issues

- **A rule that is wrong or missing:** give the rule id, or the part and concern, say what it
  should hold and why, and link a public source that backs it.
- **A tool binding that is wrong:** give the rule id, the tool and the setting, and the tool's
  version.
- **A security problem:** please don't open an issue. See [SECURITY.md](SECURITY.md).

## Rules change through gragas, never by hand

Every change to a rule, a source or a binding goes through the
[gragas](https://github.com/birdtable/gragas) command line. Each command shows its plan, writes only
with `--apply`, and records one line in `rulebook/history.jsonl`. A hand edit of a lifecycle field
(status, strength, ids, sources, bindings) leaves the history wrong, and the checks refuse it.

```sh
gragas rule new                          # add a draft rule to a concern
gragas rule edit <id> ... --apply        # change a rule's owner, dates, scope, links or sources
gragas rule promote <id> --apply         # proposed, then trial, then active
gragas rule retire <id> --apply          # retire a rule and keep its id
gragas source new                        # record a source
gragas bind <id> --key <entry> --apply   # bind a rule to the tool setting that holds it
gragas undo --apply                      # take back the last change, with a new entry
```

`gragas <command> --help` says what each takes. A rule's id is never reused or changed.

## Before you push

```sh
gragas validate
gragas check
```

Both must end `done`. A count in `rulebook/baseline.json` may fall but never rise.

## Pull requests

- Keep a pull request to one change, and say in its description what it changes and why.
- A new rule or a stricter one cites a public source, or it stays `proposed`.
- Write commit messages as a short summary line, then a blank line and the why.

By contributing, you agree that your contribution is licensed under the
[Apache License 2.0](LICENSE).
