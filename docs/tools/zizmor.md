# zizmor

The rulebook's workflow security audit, at 1.32.0, run offline. The plugin writes no config: the project writes its own.

| Audit | Rule |
|---|---|
| `unpinned-uses` | `supply.workflows.2`: every action is pinned to a commit. |
| `excessive-permissions` | `supply.workflows.3`: a token is read-only. |
| `template-injection` | `supply.workflows.8`: a value from outside reaches a script through the environment. |

The second holds only the read-only half: no audit knows which repositories a job needs. zizmor's default run doesn't
report write permissions at the top of a workflow with one job; a project sees them with `--persona=pedantic`.

zizmor honours a `# zizmor: ignore[<audit>]` comment in a workflow, and the plugin does not list it, so a finding waived
that way is not shown.
