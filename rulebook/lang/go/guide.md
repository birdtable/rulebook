# Go

Type: guide. Status: current. As of 2026-12-22.

This is the guide of the go part. It holds what only Go has. Each sentence carries its own word: "must" is held by a rule of that strength, "should" is the expected way, "may" is a choice, and "advice" is a suggestion no rule holds.

## Purpose

Go leaves a program's shape, its errors and its goroutines to the author. The rules of this part cover errors and panics, context, goroutines, package layout and Go tooling.

## 1. Layout and build

A program must start from one layout: programs under `cmd/<name>/` and everything else under `internal/`, with no `pkg/` folder. Adapters must live under one host folder, one package for each platform or external tool, the core must live outside it, and every package must sit in a layer named in the import table.

Outside the main package there must be no `init` function, or their count must only fall. A committed tree must hold no `replace` directive and no `go.work` file, and shipped binaries must be built with cgo disabled.

## 2. Errors

Every error must be handled or returned, and nothing swallowed. A wrapped error must use `%w` with context that says what was being done, and errors must be compared with `errors.Is` or `errors.As`, never by their message. Each error must be handled once, logged or returned and never both, and a new sentinel or typed error must exist only when a caller branches on it.

Only `main` may call `os.Exit` or a fatal log. A command must return its ending as a value that one place maps to an exit status, so that every refusal can be tested in process. An error that crosses a process or wire boundary must travel as a word from a closed list with its detail, and be typed again on the other side.

A daemon must log through `log/slog` or a handler of it, output for a person must go to stderr, and a fatal log call must not appear outside `main`.

## 3. Goroutines and state

Code must be sequential by default. A goroutine must be added only where a measured gain is cited at the `go` statement, an adapter must add no goroutine, poll or timer, and a slow read must be cached on demand with a stated hold and bound.

Locks must be released on every path, and each piece of shared state must have one writer and one owner. State may be cleared when its cause ends. An interrupt, and a termination signal where the system sends one, must stop the program cleanly through `signal.NotifyContext`.

A package that starts a goroutine must be tested with the race detector and a leak check. The race run must be in the release gate and must run locally after a change that starts or changes a goroutine. It may sit outside the push gate only when it is over that gate's measured budget.

## 4. Style and tests

Interfaces must be small, and a function must accept interfaces and return concrete types. Code should have no check for a state that cannot happen and no wrapper that only forwards a call; such pass-throughs should be counted per package and read as a list, with no limit.

The linters for resources and contexts must stay on in every program: `bodyclose`, `noctx`, `contextcheck`, `sqlclosecheck` and `rowserrcheck`.

Tests must use the standard testing package only. A helper must call `t.Helper`, a table case must be named by its claim and a test must check one behaviour. A package's tests must build with every sibling outside its declared imports unresolvable, and a suite that still passes with the source under test removed fails as empty.

## 5. The development cycle

At commit, the formatter and the module tidy may run as diffs that list what differs and rewrite nothing. The push lint may run vet and the shared preset with the parallel-test linters on, with each test that runs alone carrying a comment that names the process state it needs. The tools step may fetch the whole module graph, so a fresh clone builds, and cross-compile once for another system with the network blocked.

