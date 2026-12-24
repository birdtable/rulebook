# lefthook preset

The shared git hooks for a repository whose packages npm installs. Read against lefthook 2.3.3.

- `gate-hooks.yml`: before a commit and before a push, one job each that runs the project's own `gate`
  script (`gates.command.1`). The script takes `--tier commit` and `--tier push`, and the commit tier
  only checks (`gates.hooks.3`).

The project's file is `lefthook.yml` at the root, and it extends the preset by path:

```yaml
extends:
  - <where the preset is>/gate-hooks.yml
```

It may add jobs under other names. It extends no second file. It does not name `gate` or `gate-commit` again, switch a hook or a job
off (`skip`, `only`, `exclude_tags`), pull in `remotes`, or point lefthook at another program (`rc`,
`lefthook`). There is no second lefthook config file, and no `lefthook-local.yml` is tracked: a local file
is merged last and wins over both.

The check knows the preset by its file name, not its content: a changed copy called `gate-hooks.yml`
passes it.

## Committed agent settings

A hook cannot refuse what stops the hooks: with `LEFTHOOK=0` or `LEFTHOOK=false` the hooks run no job.
So the committed agent settings deny the bypasses (`gates.hooks.5`). `deny.json` holds the lines; add each,
as written, to `permissions.deny` in `.claude/settings.json`.

**The deny lines are a help. The CI run of the same gate before main is the wall.**

Not covered by the lines:

- `-n` inside another bundle of short flags (`git commit -sn`), or a git alias;
- other spellings of `core.hooksPath` in mixed case, and the `GIT_CONFIG_*` variables;
- `lefthook uninstall`, and a hook file removed or edited in the hooks folder;
- a variable set outside the command, a second name for the same program, and a tool that reads no such
  settings.
