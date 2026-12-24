# actionlint

The rulebook's workflow linter, at 1.7.12. The plugin writes no config: the project writes its own.

`supply.workflows.2` binds `syntax-check`. actionlint also reports untrusted input in a script, under `expression`.
`supply.workflows.8` asks that there be none, and zizmor's `template-injection` holds it, so `expression` is not bound.

The plugin turns `shellcheck` and `pyflakes` off, so this tool lints no script inside a workflow.
