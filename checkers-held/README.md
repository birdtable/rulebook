# Checker code held out of the release

The checkers in this folder are built and tested here, and they are not part of a release. A release carries
checker code only with a publisher the rulebook's governance names, and gragas cannot yet write that name. They
come back under `rulebook/checkers/` once it can.

| Folder | What it holds |
|---|---|
| `eslint-plugin` | the rulebook's own ESLint rules |
| `go-analyzers` | the Go analyzers, built as one vet tool |
| `licence-exceptions` | the check of dated licence exceptions |
| `coverage-floor` | the check of each file's committed coverage floor |
| `tsconfig-overlay` | the check of what a project compiler file sets |
| `package-pins` | the check of a pnpm repository's manifest pins, install allowlist and Node major |

The Go module path of `go-analyzers` still names `checkers/go-analyzers`, the place it is released from.
