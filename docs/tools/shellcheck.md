# ShellCheck

The rulebook's bindings name ShellCheck codes, and the preset is the `.shellcheckrc` written from them. It takes
ShellCheck 0.12.0. No preset file is here yet.

## What the preset can set

- **Codes.** A code is on by default unless it comes from an optional check.
- **No severity.** A `.shellcheckrc` holds none, so a finding carries the level ShellCheck gives its code, with
  `style` read as `info`. A preset can't raise or lower it.
- **No file list.** ShellCheck lints the files it is given. `supply.workflows.4` asks that a script be found by its
  first line rather than its extension, so the project's own task has to select the files that way.

## Optional checks

The preset switches on none. A check is switched on by binding one of its codes, and no rule asks for one.

| Optional check | Codes |
|---|---|
| `add-default-case` | SC2249 |
| `avoid-negated-conditions` | SC2335 |
| `avoid-nullary-conditions` | SC2243, SC2244 |
| `check-extra-masked-returns` | SC2312 |
| `check-set-e-suppressed` | SC2310, SC2311 |
| `check-unassigned-uppercase` | none of its own: it widens SC2154 |
| `deprecate-which` | SC2230 |
| `quote-safe-variables` | SC2248 |
| `require-double-brackets` | SC2292 |
| `require-double-equals` | SC2338 |
| `require-variable-braces` | SC2250 |
| `useless-use-of-cat` | SC2002 |
