# Drafts: ast-grep pattern rules

One file per planned binding, in ast-grep's rule-file shape (id, language, severity, message, rule).
Not run yet, not bound, no plant yet: unproven drafts. The binding will carry `rule` as its
`--value-file` and `language` and `message` as options, once the plugin's preset can write its files.
Nine rules read as pattern rules: cli.exit.2, code.comments.2, postgres.schema.3, store.state-files.2,
store.state-files.5, cli.commands.9, cli.config.4, cli.config.5, arch.shared.8. supply.workflows.1 is
left out: its definition records an ast-grep check failing three of five restructurings, a parse-based check passing six of six.
