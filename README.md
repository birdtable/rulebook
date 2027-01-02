<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/mark/rulebook-banner-dark.svg">
    <source media="(prefers-color-scheme: light)" srcset="docs/mark/rulebook-banner-light.svg">
    <img src="docs/mark/rulebook-banner-light.svg" width="289" alt="The rulebook mark, an open book, one ruled line in teal, then gragas's feather in teal to indigo and the name.">
  </picture>
</p>

Release 7.0.0 of this rulebook needs gragas 0.13.0 or later.

The rules a project's code, tests and delivery are held to, written once and checked by tools.

[![License](https://img.shields.io/badge/license-Apache--2.0-blue)](LICENSE)

## Set up a project

<!-- ahead-of-release -->
> This page is ahead of the last release: it describes the next one, which needs gragas 0.13.0, and neither is
> released yet. To set up release 7.0.0, follow
> [the page as it was for that release](https://github.com/birdtable/rulebook/blob/e1e8394fb42b0db7479528e7c52c939b003b1f4e/README.md).

<!-- /ahead-of-release -->
On Windows, gragas doesn't read the configs of ESLint, tsc and markdownlint-cli2, because it can't cut a
program off from the network there; `gragas check` lists them as not checked.

Install [gragas](https://github.com/birdtable/gragas), which reads the rulebook:

```sh
go install github.com/birdtable/gragas/cmd/gragas@v0.13.0
```

A project with the part `ts` first installs the release by its commit, as
[the ESLint page](docs/tools/eslint.md#the-release-itself) says, and keeps `--installed gragas-rules` in the lines below;
a project without it leaves that flag out.

Then run this in the project, naming in `--tags` the [parts](#parts) you follow and the [kinds](#kinds) of
program it is. The line here is for a command-line program written in Go and TypeScript.
Without `--apply`, as here, it only shows the plan. Tell gragas which git to run first: `programs.git` in its
settings file, or `GRAGAS_GIT`.

```sh
gragas init --kind project --rulebook gragas-rules \
  --from https://github.com/birdtable/rulebook --version 7.0.0 \
  --tags part:code,part:tests,part:go,part:ts,part:cli,part:gates,part:supply,kind:cli \
  --installed gragas-rules
```

Where the release's plugins are not approved on this machine yet, gragas writes nothing: the plan names them
and prints the line that shows what they may do, with the release's hash. Run it:

```sh
gragas plugin approve --from https://github.com/birdtable/rulebook --version 7.0.0 \
  --content-hash t2:<hash>
```

Approving is your own decision: it lets gragas run the plugins' code on your machine, with the grants they list.
The line above records nothing. It shows every plugin of the release, with its grants and its digest, and ends on
the line to type. The release also ships checks, which are code by the publisher `birdtable`: `init` writes nothing
until `--publisher birdtable` says yes to them. Read the grants, type that line, then set the project up:

```sh
gragas plugin approve --from https://github.com/birdtable/rulebook --version 7.0.0 \
  --content-hash t2:<hash> --digest sha256:<digest> --apply
gragas init --kind project --rulebook gragas-rules \
  --from https://github.com/birdtable/rulebook --version 7.0.0 \
  --tags part:code,part:tests,part:go,part:ts,part:cli,part:gates,part:supply,kind:cli \
  --installed gragas-rules --publisher birdtable --apply
gragas fetch --apply
```

`init` writes the pin, `.gragas/pin.json`. The release's fingerprint stands in `.gragas/lock.json`, not in the pin:

```json
{
  "format": 1,
  "rulebooks": [
    {
      "name": "gragas-rules",
      "source": "https://github.com/birdtable/rulebook",
      "version": "7.0.0",
      "publishers": ["birdtable"]
    }
  ],
  "tags": [
    "part:code",
    "part:tests",
    "part:go",
    "part:ts",
    "part:cli",
    "part:gates",
    "part:supply",
    "kind:cli"
  ]
}
```

### What `init` does not print

A project adds these itself, where they apply to it:

- A step of CI runs the rulebook's own checker from the `gragas-rules` package, so a project without the part `ts`
  installs that package too, with [the command on the ESLint page](docs/tools/eslint.md#the-release-itself), and
  keeps `node_modules/` out of git.
- The place `installed-manifests` names a folder of plain copies that
  [a step of CI makes after the install](checkers/project-config/README.md#the-installed-manifests).
- With the part `supply`, [the licence rules](checkers/licence-exceptions/README.md) read the package manager's own
  lists. A step of CI makes them after the install, as `all.json` and `prod.json` at the root and as
  `.gragas/made/licences-all.json` and `.gragas/made/licences-prod.json`, all kept out of git. The dated exceptions
  are in `licence-exceptions.json` at the root, `{"exceptions": []}` where there is none.
- Those rules read `pnpm-lock.yaml`. A project on npm lowers each one it cannot be held to, with a line in the pin's
  `level` list and then `gragas preset --apply`:
  `{"for": "rule:supply.licences.1", "is": "report", "reason": "An npm project: no pnpm-lock.yaml."}`
- A new Go project with no Taskfile yet holds a dated exemption of `gates.command.1` in `gate/exemptions.json`:
  `{"exemptions": [{"id": "gates-command-1", "rule": "gates.command.1", "path": ".", "reason": "no tiers yet",
  "exit": "go.mod", "owner": "<who>", "expires": "<date>"}]}`

Each release is a tag, named `v` and the version in `rulebook/rulebook.json`. Pin a tag, not a branch.

A project that an older gragas set up on release 2.0.0 moves with the upgrade steps in
[gragas 0.7.0's release notes](https://github.com/birdtable/gragas/releases/tag/v0.7.0).

### A project on 1.x

A project set up with a 1.x release holds `.gragas/pin.yaml`, which today's gragas does not read.
`gragas check` says so and prints the line that sets the project up again.

1. Remove `.gragas/pin.yaml`, with the `lock.yaml` and `state.yaml` beside it where they are there.
2. Run the printed line in the repository's root. It shows the plan and ends as declined (exit 6).
3. Approve the release's plugins as above, with the line the plan prints. Then run the line from step 2 again with
   `--publisher birdtable --apply` added, and `gragas fetch --apply`.
4. Commit the new files under `.gragas/`.
5. If the project pins gragas itself in a tools file, raise it there. Nothing gragas prints says so.
6. `.gragas/plugins`, the old list of plugins, is not used any more and may go, unless a file of yours names it.

Then add the lines `init` printed; `check` lists those still missing. Replace any presets you copied by hand.

This was tried from 1.1.0 to release 2.0.0 with gragas 0.5.0, up to the `--apply` run and the checks after it,
on two Go libraries. No later release has been tried this way.

### Parts

| Layer | Parts of 7.0.0, as `part:<name>` |
|---|---|
| Base | `arch` `code` `tests` `gates` `supply` `docs` `agents` |
| Language | `go` `ts` `py` |
| Program | `cli` `daemon` `service` `web` `pages` |
| Framework | `react` `astro` `liquid` |
| Data | `store` `postgres` `dynamodb` |
| Cloud | `aws` `lambda` `sst` |

### Kinds

| Kind, as `kind:<name>` | What the project is |
|---|---|
| `cli` | A program run from a terminal, one command at a time |
| `daemon` | A program that runs in the background under a service manager |
| `service` | A program that answers requests over HTTP |
| `web-app` | Pages used in a browser, built from components and served by the product |
| `library` | Code other code imports, with no program of its own |
| `platform-library` | A library that hides what differs between operating systems |
| `site` | Pages built ahead of time and served as files |
| `cloud-service` | A service on a cloud provider's managed functions, tables and queues |
| `docs` | A repository of Markdown or pages, with no program to build |

### Marks

A mark says what a program has or does without, such as `no-identity` (no sign-in: every view is public) or
`no-jobs`. Name each in `--tags` as `mark:<name>`, or add it to the `tags` of `.gragas/pin.json`. The names are the rows of [`rulebook/tags.jsonl`](rulebook/tags.jsonl) whose `dimension_id`
is `mark`.

### Plugins

Release 7.0.0 locks these plugins from
[gragas-plugins](https://github.com/birdtable/gragas-plugins):

| Plugin | Version |
|---|---|
| eslint | 5.2.0 |
| ast-grep | 5.0.1 |
| golangci-lint | 8.0.0 |
| markdownlint-cli2 | 4.0.1 |
| tsc | 5.0.2 |
| actionlint | 6.1.0 |
| agnix | 5.0.2 |
| zizmor | 5.1.0 |
| commitlint | 4.0.0 |
| knip | 4.0.0 |
| syncpack | 4.0.1 |
| dependency-cruiser | 5.0.0 |
| jscpd | 4.0.0 |
| claude-code | 1.0.0 |
| rulebook-checks | 1.0.0 |
| changie | 1.0.0 |
| cspell | 4.0.0 |
| gitleaks | 6.0.0 |
| go | 5.0.2 |
| goreleaser | 1.0.0 |
| html-validate | 4.0.1 |
| lychee | 5.0.0 |
| spectral | 4.0.0 |
| squawk | 5.0.0 |
| stylelint | 4.1.0 |

## What it holds

This rulebook holds more than 1,100 rules, each a short statement with a strength (must, should or may), a
status, the reasoning behind it and the sources that back it. Where a tool can hold a rule, the rule
names the tool and the setting that holds it, so a project's linters, formatters and gates follow the
rulebook instead of drifting from it. It's for teams that want one written standard across many
repositories and languages, kept by tools rather than by memory.

gragas checks the rulebook, generates the files made from it and records in its history the changes made through its commands.

## Layout

The book itself is under `rulebook/`: the rules, one line a rule, and the tables they name, files ending
`.jsonl` with one JSON object a line:

| Path | What it holds |
|---|---|
| `<layer>/<part>/rules/<concern>.jsonl` | The rules, one line each: statement, strength, status, tags, scopes, reasoning, sources, relations, exemptions, pairs and the tool settings that hold it. |
| `sources.jsonl` | The standards, guides, studies and vendor documents that back rules. |
| `dimensions.jsonl`, `tags.jsonl`, `tag_relations.jsonl`, `tag_matchers.jsonl` | The parts, concerns, kinds of program and subjects, and how they are grouped, related and matched. |
| `scopes.jsonl`, `scope_tags.jsonl` | Where rules apply. |
| `tools.jsonl` | The tools rules name, and the parts each is for. |
| `pairs/<rule>/<n>/` | A bad and a good example of a rule. |
| `decisions.jsonl` | The decisions about the book, each with what it rejected. |
| `<layer>/<part>/guide.md` | A part's guide: it sums up the part's rules and says what they can't carry. |
| `rulebook.json` | The rulebook's name, version, licences, governance, owners, parts, layers and guides. |
| `history.jsonl` | The record of the changes made through gragas's commands. |

Beside it, at the repository's root, `presets/` holds what a person writes for a tool's config, `held/` the configs and
scripts a project takes by hand, in no release,
`plugins/` the tool plugins gragas runs, each version with its recorded cases, and `tools.yaml`
every tool the repository's own CI steps run, pinned. `checkers/` holds the book's own
checkers. A release holds a checker that has a row in `rulebook/checkers.jsonl`, and a project that runs one
names its publisher, `birdtable`, in `.gragas/pin.json`.
The shared checks its CI calls from birdtable/ci (links and the secret scan) pin their own tools there.

A tool's config made from the rules is not kept here: gragas writes it into a release and a project.
`presets/golangci-lint/settings.yml` is the hand-written settings golangci-lint's config is joined with.

A release's `presets/tsc/tsconfig.json`, the strict core, is one of those written files. In a project gragas builds it
at `.gragas/presets/tsc/tsconfig.json`, and the project's `tsconfig.json` extends it and sets the module mode:
see [the TypeScript preset](held/tsc/README.md). Two hand-written files in `held/tsc/` hold the module modes.

The layers are `base` (every project), `lang` (Go, Python, TypeScript), `program` (CLI, daemon,
service, web app, pages), `framework` (Astro, Liquid, React), `data` (DynamoDB, Postgres, stores) and
`cloud` (AWS, Lambda, SST).

Some rules are bound only to a tool that none of the plugins above serves, so gragas does not check them:
`gragas coverage` is the way to see which.

<!-- no-cell -->
<!-- /no-cell -->

## The Go analyzers

The rulebook's own Go rules are vet analyzers that a project takes as a module with `go get -tool`: see
[`checkers/go-analyzers`](checkers/go-analyzers/README.md#take-it-in-a-project).

## Ask about a rule

`gragas explain <id>` says what holds a rule, and `gragas coverage` lists the rules tools hold and
those none hold.

Every rule in force says what it is about: one or two subjects, such as `subject.security` or `subject.testing`,
in its `tags`. The subjects are the rows of [`rulebook/tags.jsonl`](rulebook/tags.jsonl) whose `dimension_id` is
`subject`, each with a sentence that says what it covers. To list the rules of one:

```sh
gragas query "SELECT rule_id FROM rule_tags WHERE tag_id = 'subject.security'"
```

## Contributing

See [CONTRIBUTING.md](CONTRIBUTING.md) for how the book is changed and checked.

## Licence

[Apache License 2.0](LICENSE).
