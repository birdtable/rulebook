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
Without `--apply` it only shows the plan. Put the release's content hash in place of `t2:HASH`. Tell
gragas which git to run first: `programs.git` in its settings file, or `GRAGAS_GIT`.

```sh
gragas init --kind project --from https://github.com/birdtable/rulebook \
  --rulebook gragas-rules --version 1.5.0 --content-hash t2:HASH --parts arch --apply
```

It writes the pin, `.gragas/pin.json`, one line:

```json
{"content_hash":"t2:HASH","format":1,"rulebook":"gragas-rules","source":"https://github.com/birdtable/rulebook","tags":["part:arch"],"version":"1.5.0"}
```

If you pinned an earlier tag by hand or copied presets, first take out `.gragas/pin.yaml` with the
`lock.yaml` and `state.yaml` beside it, and replace your copies with 1.5.0's.

This rulebook holds more than 1,100 rules, each a short statement with a strength (must, should or may), a
status, the reasoning behind it and the sources that back it. Where a tool can hold a rule, the rule
names the tool and the setting that holds it, so a project's linters, formatters and gates follow the
rulebook instead of drifting from it. It's for teams that want one written standard across many
repositories and languages, kept by tools rather than by memory.

The rulebook is read and changed by [gragas](https://github.com/birdtable/gragas), which checks it,
generates the files made from it and records every change in its history.

## Layout

The book itself is under `rulebook/`:

| Path | What it holds |
|---|---|
| `rulebook.yaml` | The rulebook's name, version, licences, owners and governance. |
| `parts.yaml` | The parts, the layers they sit in, and which products take each part. |
| `products.yaml` | The kinds of product a rule can apply to. |
| `structure.yaml` | How parts and concerns are laid out. |
| `sources.yaml` | The standards, guides, studies and vendor documents the rules cite. |
| `decisions.yaml` | The decisions about the book, each with what it rejected. |
| `<layer>/<part>/rules/<concern>.yaml` | The rules of one concern of one part. |
| `<layer>/<part>/tools.yaml` | The tools that hold the part's rules, where a tool holds any. |
| `<layer>/<part>/guide.md` | A part's guide, where it has one: what the rules cannot carry. |
| `pairs/<rule>/<n>/` | A bad and a good example of a rule. |
| `ids.lock` | Every rule id ever given out, so an id is never reused. |
| `history.jsonl` | One line for every change made through gragas. |
| `identity-answers.yaml` | The answers the rulebook was set up with. |

Beside it, at the repository's root, `presets/` holds the tool configs made from the book,
`plugins/` the tool plugins gragas runs, each version with its recorded cases, and `tools.yaml`
every tool the repository's own CI steps run, pinned. `checkers-held/` holds the book's own
checkers, which are not part of a release yet. The shared checks its CI calls from
birdtable/ci (links and the secret scan) pin their own tools there.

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

The version is in `rulebook/rulebook.yaml`, and each release is a tag of that version. Pin a tag,
not a branch.

## Contributing

Rules change through gragas, never by hand. See [CONTRIBUTING.md](CONTRIBUTING.md).

## Licence

[Apache License 2.0](LICENSE).
