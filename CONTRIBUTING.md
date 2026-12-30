# Contributing

Thanks for helping. Issues and pull requests are both welcome.

## Issues

- **A rule that is wrong or missing:** give the rule id, or the part and concern, say what it
  should hold and why, and link a public source that backs it.
- **A tool binding that is wrong:** give the rule id, the tool and the setting, and the tool's
  version.
- **A security problem:** please don't open an issue. See [SECURITY.md](SECURITY.md).

## How the book changes

The book is a set of tables under `rulebook/`: files ending `.jsonl`, one JSON object a line. A
rule's own line in `rules.jsonl` changes through a [gragas](https://github.com/birdtable/gragas) command. Each shows its plan,
writes only with `--apply`, and records one line in `rulebook/history.jsonl`.

```sh
gragas rule new                  # add a draft rule to a concern
gragas rule edit <id> ...        # its statement, strength, owner or dates
gragas rule promote <id> ...     # one step up: proposed, trial, active, on a decision
gragas rule demote <id> ...      # take a trial or active rule back to proposed
gragas rule retire <id> ...      # retire a rule and keep its id
```

`gragas <command> --help` says what each takes. A rule's id is never reused or changed,
and its status is never set by hand.

Everything else is edited by hand. Write a row like its neighbours, with the same keys in the same
order. `gragas validate` names what is not in canonical form, and `gragas validate --apply` rewrites it.

| To change | Edit, under `rulebook/` |
|---|---|
| A rule: its definition, pros and cons, sources, tags, scopes, relations, exemptions, pairs and the tool settings that hold it | its line in `<layer>/<part>/rules/<concern>.jsonl` |
| A new source | `sources.jsonl` |
| Tags and how they are recognised | `tags.jsonl`, `tag_relations.jsonl`, `tag_matchers.jsonl`, `dimensions.jsonl` |
| Where rules apply | `scopes.jsonl`, `scope_tags.jsonl` |
| A tool a binding names, and the parts it is for (`parts`; none: every project) | `tools.jsonl` |
| A rule's examples | `pairs/<rule id>/<number>/` with a bad and a good file, and the pair in the rule's line |
| A decision about the book | `decisions.jsonl` |
| A part's guide | `<layer>/<part>/guide.md` |
| The book's version and governance, its owners, parts and guides | `rulebook.json` |

Two owners in `rulebook.json` are for checker code. `birdtable` is the project, which publishes the
checks here. `agent-reviewer` is an AI agent of this project, not a person: it is the second reviewer of
a check it did not build.

`gragas rule new` writes the rule and its id in `ids.lock`, and nothing else: add its tags,
reasoning and sources by hand.

Never edit `history.jsonl` by hand. No tool config made from the rules is kept here.

## Before you push

Install gragas as [README.md](README.md) says. The plugins in `plugins/` run only once you have approved
them on your machine: `gragas plugin approve --from-lock` shows what each one may run, and the line to
type to approve it.

From the repository's root:

```sh
gragas validate
GRAGAS_BASE_REF=origin/main gragas check
```

Both must end `done`. `gragas check` also needs to know which git to run: `programs.git` in gragas's
settings file, or `GRAGAS_GIT`.

## Releases

`gragas release` writes the new version row in `rulebook.json` and a line of `history.jsonl`. A release is
finished when a pull request has laid both on `main`, as the release wrote them and never by hand.
`.github/ci/version-row.sh` is red in CI while the row is not the newest released `v*` tag's version.

## Pull requests

- Keep a pull request to one change, and say in its description what it changes and why.
- A new rule or a stricter one cites a public source, or it stays `proposed`.
- Write commit messages as a short summary line, then a blank line and the why.

By contributing, you agree that your contribution is licensed under the
[Apache License 2.0](LICENSE).

## Releasing

Run the `release-dry` workflow on main. It tries the commit in empty projects with the pinned gragas and, only when
that is green, builds the release in two jobs; check that both `release.txt` files are equal and look through the
artifacts. Then run the `release` workflow with the `t2` and `texts` values. It opens a
pull request with the records; checks do not start on it by themselves, so add the `ci:full` label.
