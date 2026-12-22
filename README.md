<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/mark/rulebook-banner-dark.svg">
    <source media="(prefers-color-scheme: light)" srcset="docs/mark/rulebook-banner-light.svg">
    <img src="docs/mark/rulebook-banner-light.svg" width="289" alt="The rulebook mark, an open book, one ruled line in teal, then gragas's feather in teal to indigo and the name.">
  </picture>
</p>

Release 1.5.0 of this rulebook is for gragas 0.2.0.

The rules a project's code, tests and delivery are held to, written once and checked by tools.

[![License](https://img.shields.io/badge/license-Apache--2.0-blue)](LICENSE)

To set up a project on release 1.5.0, run this in it with gragas 0.2.0, naming the parts you follow.
Without `--apply` it only shows the plan. Tell gragas which git to run first: `programs.git` in its
settings file, or `GRAGAS_GIT`.

```sh
gragas init --kind project --from https://github.com/birdtable/rulebook \
  --rulebook gragas-rules --version 1.5.0 --parts arch --apply
```

It writes the pin, `.gragas/pin.json`, one line, and fills in the content hash itself:

```json
{"content_hash":"t2:<written by gragas init>","format":1,"rulebook":"gragas-rules","source":"https://github.com/birdtable/rulebook","tags":["part:arch"],"version":"1.5.0"}
```

If you pinned an earlier tag by hand or copied presets, first take out `.gragas/pin.yaml` with the
`lock.yaml` and `state.yaml` beside it, and replace your copies with 1.5.0's.

This rulebook holds more than 1,100 rules, each a short statement with a strength (must, should or may), a
status, the reasoning behind it and the sources that back it. Where a tool can hold a rule, the rule
names the tool and the setting that holds it, so a project's linters, formatters and gates follow the
rulebook instead of drifting from it. It's for teams that want one written standard across many
repositories and languages, kept by tools rather than by memory.

The rulebook is read and changed by [gragas](https://github.com/birdtable/gragas), which checks it,
generates the files made from it and records in its history the changes made through its commands.

## Layout

The book itself is under `rulebook/`. It is a set of tables, files ending `.jsonl` with one JSON
object a line, and a few files beside them:

| Path | What it holds |
|---|---|
| `rules.jsonl` | Every rule: its id, statement, strength and status. |
| `rule_reasoning.jsonl` | Each rule's definition, pros and cons. |
| `sources.jsonl`, `rule_sources.jsonl` | The standards, guides, studies and vendor documents, and which back each rule. |
| `tags.jsonl`, `rule_tags.jsonl` | The parts, concerns and kinds of program, and which each rule carries. |
| `dimensions.jsonl`, `tag_relations.jsonl`, `tag_matchers.jsonl` | How the tags are grouped, related and matched. |
| `scopes.jsonl`, `scope_tags.jsonl`, `rule_scopes.jsonl` | Where a rule applies. |
| `rule_relations.jsonl` | How rules relate to each other. |
| `bindings.jsonl`, `binding_options.jsonl`, `tools.jsonl` | The tool settings that hold a rule. |
| `example_pairs.jsonl`, `pairs/<rule>/<n>/` | A bad and a good example of a rule. |
| `exemptions.jsonl` | Where a rule is set aside. |
| `decisions.jsonl` | The decisions about the book, each with what it rejected. |
| `documents.jsonl`, `document_sections.jsonl`, `<layer>/<part>/guide.md` | A part's guide: what the rules cannot carry. |
| `<layer>/<part>/tools.yaml` | A part's choice of tools. |
| `parts.yaml` | The parts, the layers they sit in, and which products take each part. |
| `rulebook.jsonl`, `rulebook_owners.jsonl` | The rulebook's name, version, licences, governance and owners. |
| `ids.lock` | Rule ids already given out: gragas refuses a book that has lost one. |
| `history.jsonl` | The record of the changes made through gragas's commands. |

Beside it, at the repository's root, `presets/` holds the tool configs made from the book,
`plugins/` the tool plugins gragas runs, each version with its recorded cases, and `tools.yaml`
every tool the repository's own CI steps run, pinned. `checkers-held/` holds the book's own
checkers, which are not part of a release yet. The shared checks its CI calls from
birdtable/ci (links and the secret scan) pin their own tools there.

A Go project takes `presets/golangci-lint/.golangci.yml`, which has the linters' settings and no cap
on findings. `golangci.json` beside it holds only which linters the book binds, without their
settings. Don't start golangci-lint with it: depguard then refuses every import outside the standard
library.

`presets/tsc/tsconfig.json` is the strict core. Two hand-written entries beside it add the module mode, and a
TypeScript project extends the one that fits: `tsconfig.app.json` for a bundled program,
`tsconfig.library.json` for a package that Node loads.

The layers are `base` (every project), `lang` (Go, Python, TypeScript), `program` (CLI, daemon,
service, web app, pages), `framework` (Astro, Liquid, React), `data` (DynamoDB, Postgres, stores) and
`cloud` (AWS, Lambda, SST).

## Quick start

Install gragas, then check the rulebook from the repository's root:

```sh
go install github.com/birdtable/gragas/cmd/gragas@v0.2.0
gragas validate
```

`gragas validate` lists each finding with its file and line, and ends `done` when there are none.
`gragas explain <id>` says what holds a rule, and `gragas coverage` lists the rules tools hold and
those none hold.

## Versions

The version is in `rulebook/rulebook.jsonl`, and each release is a tag of that version. Pin a tag,
not a branch.

## Contributing

A rule is added, changed, promoted, demoted and retired through gragas, never by hand. See [CONTRIBUTING.md](CONTRIBUTING.md).

## Licence

[Apache License 2.0](LICENSE).
