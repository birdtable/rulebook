# Checkers

The rulebook's own checkers, one folder each, built and tested here; `rulebook/checkers.jsonl` holds a row for each
but `package-pins`, which is in no release. A release holds each of the others, at
`checkers/<name>/`.

| Folder | What it holds |
|---|---|
| `eslint-plugin` | the rulebook's own ESLint rules |
| `go-analyzers` | the Go analyzers, built as one vet tool |
| `licence-exceptions` | the check of dated licence exceptions |
| `coverage-floor` | a check of each file's committed coverage floor, which a project runs itself: no rule runs it |
| `tsconfig-overlay` | the check of what a project compiler file sets |
| `package-pins` | the check of a pnpm repository's manifest pins, install allowlist and Node major (in no release) |

A checker's tests lie in its `test/` folder (`tsconfig-overlay` has `against-compiler/` too); `go-analyzers` keeps them beside its packages under `internal/` as well.

The Go module path of `go-analyzers` still names `checkers/go-analyzers`, the place it is released from.
