# ESLint preset

`eslint.config.js` is generated from the rulebook by `gragas preset`. It holds rule entries only. A project
registers the plugins the keys name, among them `check-file` (eslint-plugin-check-file) and `vitest`
(@vitest/eslint-plugin), and a parser for TypeScript.

## Lower limits a project declares

The preset holds the book's own defaults. A project that declares a lower limit sets it in its own config,
after the preset, at `error`, and keeps the old findings in ESLint's bulk-suppression file, which only shrinks.

| Limit | Key | In the preset |
|---|---|---|
| lines in a file (and in a component, with a `files` block) | `max-lines` | 1000 |
| lines in a function | `max-lines-per-function` | no entry |
| parameters | `max-params` | no entry (code.size.4 is proposed; its limit is 4) |
| cyclomatic complexity | `complexity` | no entry |
| nesting depth | `max-depth` | no entry |

`naming-convention` is not in the preset: its options are a list, which the generator cannot write yet.
