# go-analyzers

The rulebook's Go analyzers, built as one vet tool. Each analyzer holds one rule, and its message names the rule and
what to write instead. A finding that a rule admits as a marked exception stands when the line, or the line above
it, carries `//rulebook:allow <rule> <reason>`; a marker with no reason does not count.

| Analyzer | Rule | Reports |
|---|---|---|
| `noassert` | tests.admission.2 | a test with no route to an assertion |
| `selfexpect` | tests.admission.4 | a comparison whose two sides are the same call of the code under test (marker for a test of sameness) |
| `wallclock` | tests.flakes.4 | a wall-clock reading that decides an assertion (marker for a wait deadline). Not seen: a reading handed to a function outside package `time` that does not answer yes or no, such as `math.Abs(time.Since(start).Seconds())`; or a `time.Time` handed to a helper, such as `assert.WithinDuration(t, want, time.Now(), d)`; a reading kept in a struct or other composite literal; or a reading compared with `==` or `!=` |
| `testenv` | tests.isolation.1 | a test's child process that inherits the run's environment (marker) |
| `fixedport` | tests.isolation.4 | a test listener on any address but port 0 or a socket in the test's temp folder |
| `forward` | go.style.3 | a function, or a type's every method, that only forwards a call of the same signature (marker for a seam) |

The module path is `github.com/birdtable/rulebook/checkers/go-analyzers/v3`, the folder's own place. Build it
from a checkout.

Run it, from this folder:

```sh
go build -o go-analyzers ./cmd/go-analyzers
go vet -vettool="$PWD/go-analyzers" ./...
```

The tool reads the package go vet hands it and nothing else: no network, no file outside that package, and no
effect at start-up. `test/` takes the module as a project does, from a repository of its own at the tag
`checkers/go-analyzers/v<version>`, with `go get -tool` and `go vet -vettool`, and holds that a plain `v<version>`
tag is no release of it. Each analyzer's tests plant the finding in `testdata/src/plant` and hold a clean control in
`testdata/src/control`. `surface.txt` lists what the module exports; `go test ./internal/surface` is red when it
differs from the code, and `go test ./internal/surface -update` writes it.
