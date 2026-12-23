# Checker code

The rulebook's own checkers, for what no existing linter rule can say. Each folder holds its source, its tests
and its declaration, `checker.yaml`. A release carries them under `checkers/`.

| Folder | What it holds |
|---|---|
| `eslint-plugin` | the rulebook's own ESLint rules |
| `go-analyzers` | the Go analyzers, built as one vet tool |
| `licence-exceptions` | the check of dated licence exceptions |
| `coverage-floor` | the check of each file's committed coverage floor |
| `tsconfig-overlay` | the check of what a project compiler file sets |
| `package-pins` | the check of a pnpm repository's manifest pins, install allowlist and Node major |

The Go module path of `go-analyzers` names `checkers/go-analyzers`, its place in a release.
