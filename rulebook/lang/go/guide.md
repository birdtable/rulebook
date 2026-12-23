# Go

Type: guide. Status: current. As of 2026-12-23.

Go leaves a program's shape, its errors and its goroutines to the author, so this part settles them.

Programs share one layout, with entry points under `cmd`, the rest under `internal`, and adapters kept apart from the core. Someone, person or agent, who has read one program can then find their way in another. Builds depend only on what the tree holds and produce static binaries.

Errors are kept useful to whoever has to act on them: wrapped with what was being done, handled once, and compared by identity rather than message text. Only `main` ends the process, which leaves every refusal testable in process.

Concurrency is where bugs hide for years, so code is sequential until a measured gain says otherwise. A goroutine that does exist has an owner that stops it, and it is tested with the race detector and a leak check.

Style leans on small interfaces, the standard testing package and linters for leaked resources and lost contexts. Each package's tests stand on their declared imports alone, which keeps the package extractable in fact.

A project may also take up a development cycle in which commit checks report differences without rewriting files, and a fresh clone can build from what the tools step fetches.
