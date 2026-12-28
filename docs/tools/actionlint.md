# actionlint

The rulebook's workflow linter, at 1.7.12. The plugin builds `.gragas/presets/actionlint/actionlint.yaml` from the rules,
and actionlint reads it with `-config-file`. A project's own settings go in `project.yml` beside it.

`supply.workflows.2` binds `syntax-check`. actionlint also reports untrusted input in a script, under `expression`.
`supply.workflows.8` asks that there be none, and zizmor's `template-injection` holds it, so `expression` is not bound.

The plugin turns `shellcheck` and `pyflakes` off, so this tool lints no script inside a workflow.
