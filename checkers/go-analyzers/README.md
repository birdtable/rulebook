# go-analyzers

The rulebook's Go analyzers, built as one vet tool. Each analyzer holds one rule, and its message names the rule and
what to write instead. A finding that a rule admits as a marked exception stands when the line, or the line above
it, carries `//rulebook:allow <rule> <reason>`; a marker with no reason does not count.

| Analyzer | Rule | Reports |
|---|---|---|
| `noassert` | tests.admission.2 | a test with no route to an assertion |
| `selfexpect` | tests.admission.4 | a comparison whose two sides are the same call of the code under test, but for one that fails the test when the two are equal; a test that the call gives the same twice is marked (marker) |
| `wallclock` | tests.flakes.4 | a wall-clock reading that decides an assertion (marker for a wait deadline). Not seen: a reading handed to a function outside package `time` that does not answer yes or no, such as `math.Abs(time.Since(start).Seconds())`; or a `time.Time` handed to a helper, such as `assert.WithinDuration(t, want, time.Now(), d)`; a reading kept in a struct or other composite literal; or a reading compared with `==` or `!=` |
| `testenv` | tests.isolation.1 | a test's child process that inherits the run's environment (marker) |
| `fixedport` | tests.isolation.4 | a test listener on any address but port 0 or a socket in the test's temp folder |
| `forward` | go.style.3 | a function, or a type's every method, that only forwards a call of the same signature (marker for a seam) |
| `fixedfake` | tests.doubles.4 | a fake's method that returns a constant whatever it is asked, by the type's name (`-fixedfake.fakes`) (marker) |
| `manageddouble` | tests.doubles.3 | a test's double of an interface named by `-manageddouble.managed` (marker) |
| `barego` | go.concurrency.2 | a `go` statement outside the `-barego.owners` packages (marker) |
| `eventfamily` | service.events.3 | a constant event name outside `-eventfamily.families`, handed to a `-eventfamily.publish` call (marker) |
| `permissionstring` | service.outbound.1 | a constant permission not declared in a `-permissionstring.registry` package, handed to a `-permissionstring.checks` call (marker) |
| `outboxpayload` | service.outbox.6 | a `-outboxpayload.write` payload whose type is not of a `-outboxpayload.contract` package (marker) |
| `reportfield` | arch.ports.19 | in `-reportfield.deciding`, a field of `-reportfield.reports` outside `-reportfield.decides` in a condition or a map key (marker) |
| `sharedexport` | arch.shared.15 | a package that lacks a name `-sharedexport.exports` lists for it (marker on the package clause) |
| `registrycall` | arch.ports.16 | a use of a `-registrycall.register` function outside a main package at `cmd/<name>` |
| `promptflag` | cli.environment.14 | a `-promptflag.prompts` call that leaves its flag out or gives no constant, and any other read of the terminal (marker) |
| `terminalquery` | cli.environment.3 | a question to the terminal outside the `-terminalquery.rendering` packages; one asked in `init`, in `main` or in a package variable inside them; and one with no limit on the wait, in either (marker) |
| `statewriter` | daemon.units.4 | an `os` write of a path made by a `-statewriter.writers` constructor, outside that file's one writer |
| `moveflush` | store.state-files.4 | a source removed with no `Sync` of its copy and of a folder first (marker) |
| `writehandle` | arch.ports.14 | a `-writehandle.handle` function, type or variable used outside the `-writehandle.writers` packages (marker) |
| `versionfield` | store.schemas.2 | a struct with no version field, handed to a `-versionfield.write` function |
| `selectinsert` | postgres.schema.3 | a select of a table and then, in the same function, an insert into it with no `on conflict` (marker) |
| `leakcheck` | go.concurrency.6 | a `go` statement, `sync.WaitGroup.Go` or `errgroup.Group.Go`/`TryGo` in a package whose tests call neither `goleak.VerifyTestMain` nor `goleak.VerifyNone` |
| `bodycap` | daemon.resilience.1 | a call that serves HTTP while a handler reads its request body with no cap |

`manageddouble` with no `-manageddouble.managed` reports nothing: the row that binds it fills the flag, and waits until it can. Not seen:
a double in a shared package that is no test file, and a name in the flag that the package does not reach.
An empty `-fixedfake.fakes` or a space in it is an error, and so is an item of `-manageddouble.managed` that is no
`import/path.Name`, or one that names anything but an interface with a method.

`fixedfake` takes a type for a fake, of a store or of anything else, by its name alone. It does not see a method of more
than one statement, a conversion such as `[]byte("x")`, or a package variable.

`fixedport` does not see `crypto/tls.Listen`, `net.ListenMulticastUDP`, `srv.Addr = ":8080"` set after the literal, an
`http.Server` with no `Addr` that is then served (port 80), or a listener in a package-level function literal.
`testenv` does not see `os.StartProcess` or `syscall.Exec`, and any call that takes the `Cmd` settles it,
`t.Log(cmd)` too. `selfexpect` reads the equality functions it lists: `assert.Equal(t, F(2), F(2))` passes. A marker
at the end of a code line also frees the line below it.

`registrycall` does not see that a name clash refuses at start, that the command layer never imports a plug-in, a
registration made through an interface or a function of another name, or one inside the package that declares the
function, or a name in the flag that no package has, such as a typing error: that run is clean, and nothing says so.
Its flag takes no argument position. With `-registrycall.register` unset it judges nothing; `go-analyzers ./...` says
so, and `go vet -vettool=...` says nothing.

`promptflag` reads `os.Stdin`, `fmt.Scan`, `Scanf`, `Scanln` and `golang.org/x/term`'s `ReadPassword`, and lets
`os.Stdin.Fd` and `Stat` pass. It does not see anything in a package that declares a prompt, its other calls too, so a
prompt declared in the command package turns the rule off there; input a library hands on, as cobra's `InOrStdin` or
`term.NewTerminal` do; that the named flag is registered on the command that asks, that a test walks every form, a terminal opened as a file,
a form of another library, or a prompt taken as a function value. With `-promptflag.prompts` unset it judges nothing.

`terminalquery` knows a question by the library function that asks it (`muesli/termenv`, `lipgloss`, `bubbletea` v2
and `survey`'s cursor) and by its bytes in a constant text: the cursor's position, the device's attributes, the
window's size and the colours. An item of `-terminalquery.rendering` is `import/path$` for that package alone and
`import/path/` for all below it. A limit is a deadline set on a file or a context, a timer, a poll with a timeout,
or a duration handed to a function, in the function that asks, in one of its package that it names, or in every
caller of a function that only its package calls. It does not see that the limit guards this very read. A context
handed in counts for none, and neither does a deadline that another package set: such a question is red and needs
the marker. A question's text that is compared or taken out of a text, and not sent, is red too. Not seen: a library
that asks by itself when it is loaded or when it draws; a question whose bytes are put together as the program runs;
one that another package's function asks at start-up; and a render package that asks and then draws nothing. With
the flag unset it judges nothing.

`statewriter` takes each `-statewriter.writers` item as `import/path.Func@import/path`, the constructor and the package
that writes the file. It follows the path through variables of one file, `filepath.Join`, `Clean` and `+`, and
through `Dir` where the whole folder is removed or renamed. It does not see a path kept in a struct's field (the usual
`store{path: ...}`, then `s.path`), `os.Mkdir`, `os.CreateTemp`, `os.CopyFS`, the methods of `os.Root`, a path handed to another function or package, a writer of the project's own, a second process, the folder's
permissions, or what a daemon passes on for its callers. With the flag unset it judges nothing.

`selectinsert` reads the constant SQL handed to calls in one function, function literals included. SQL built at run
time, a select or an insert that starts with `with`, a select made in another function, SQL that opens with a comment such as
`-- name: GetUser`, and the second table of `from a, b` are not seen. It holds only the select-then-insert part of
the rule: that a unique index backs the key, that a test reads it back and that a status column has a check are not
read.

`moveflush` sees the order inside one function, or one function literal, and what it calls in its own package, no
further than 4 calls deep and 200 calls from one function: a flush past either limit is not seen, so that move is red
and needs the marker, and a removal past them is not judged. It does not tie the copy to its source: a function that reads
one file, writes another from something else and removes the first is red and needs the marker. It counts a folder that
`os.OpenFile` gave as a file, and it does not see a flush made in another package, so such a move is red and needs the
marker too. It reads source order,
so a `Sync` in one branch counts for all, and it takes a file that `os.Open` gave for a folder, without asking which one.
It does not see a copy in another package, a move split between a function and a literal in it, a path built twice, a
call through a variable, a goroutine, or a `Sync` whose error is dropped.

`writehandle` takes the calls that open storage for writing, the write handle's type and a package variable that holds
one, by name. The package that puts the program together opens the store and hands it on, so it belongs in
`-writehandle.writers`, and all of it is then free to write. It does not see a
handle reached under another name, as an interface or a value another package hands out, a write that needs no handle,
such as a file write, that every write is a registered operation, or that an outcome is a typed result. With
`-writehandle.handle` unset it judges nothing.

`versionfield` takes for a version an exported field whose name, or whose name in a `json`, `yaml`, `toml`, `xml`,
`cbor` or `msgpack` tag, has the word version, or is `format`, `schema` or `v` whole. It may stand in the struct, in
one it embeds or in one that a field holds, so a struct that names another thing's version passes. A type with a
`Marshal` method of its own is not judged, and nor is a value typed `any`, `[]byte`, a map or a slice. It does not see
what a reader does with an older or a newer file, or the numbered steps. A function that puts the version round the
value itself does not belong in the flag. With `-versionfield.write` unset it judges nothing.

With the flag of a rule unset, `go-analyzers ./...` says that the rule was not checked and does not pass, and
`go vet -vettool=...` says nothing. A name in a flag that no package has, such as a typing error, is not seen: that
run is clean, and nothing says so.

`barego` reports every `go` statement until the flag names the project's owner helpers. It does not see whether an owner
waits for its goroutine or stops it, or a function started by `time.AfterFunc` or `context.AfterFunc`.

All of these from `eventfamily` on, but `moveflush`, `selectinsert`, `leakcheck` and `bodycap`, judge a project's own
names, which come by flag; with their flags unset they report nothing. A function is written `import/path.Func` or
`import/path.Type.Method`, with the argument's position, where the flag takes one, counted from 1, after `:`; where
that is the variadic parameter, every argument from there on is judged. A position past the parameters is an error where
a call of the function is read, and a call whose arguments are one call of several values is reported as not judged.
A malformed flag is an error, and so is one of
`-publish` and `-families`, `-checks` and `-registry`, `-write` and `-contract`, `-reports` and `-deciding`, or
`-handle` and `-writers` set without the other. Test files are not read, but for `sharedexport`'s package clause and
`leakcheck`'s search for a check. Not seen: a name built at run time; a permission held by a slice literal; a payload
typed `any`, `[]byte`, `json.RawMessage`, a map or an interface, or set as a field of a row or of a slice of rows; a
report's field copied to a variable first, compared in a return, read through a struct that embeds the report, or read
by a method; that each field names one decision, and strict decoding; a registry row whose package is never built, and
one that names an unexported name or one a test file alone declares.

The module path is `github.com/birdtable/rulebook/checkers/go-analyzers/v3`, the folder's own place. Build it
from a checkout.

`leakcheck` takes the project's own leak-check functions by `-leakcheck.helpers`, each as `importpath.Name`, separated
by commas. It does not judge the race run, the rule's other half. It does not see a goroutine started through another
library call (`time.AfterFunc`, a `Go` method taken as a value), and it does not tell which test a `VerifyNone` covers
or whether that test runs the goroutine. A helper whose package name is not the last part of its import path (a `/v2`
path, or `go-x` holding package `x`) is not recognised unless the test file names the import. `go vet` keeps its
answers: a change to the `_test` package's files alone may not be read until a file of the package changes.

`bodycap` holds the rule's request body cap, not its cap on concurrent requests or its queues. A cap for every
handler is `http.MaxBytesHandler`, or a handler that sets `http.MaxBytesReader` and passes the request on; one
is enough for the whole program, whichever server it wraps. A handler's own cap is `http.MaxBytesReader` or
`io.LimitReader` in it. It reads the packages of the server's own module that the server's package imports, used
or not, and sees no handler or cap of another module, and no body read by a helper that takes the request alone.
A cap anywhere in a handler counts for all its reads, and a request copied first (`r.WithContext`, `r.Clone`) is
not followed. Some capped reads are reported: a cap set by another module's middleware, or by a helper given
`r.Body`, or an `io.LimitedReader` literal; `http.MaxBytesHandler` round the server settles each.

## Take it in a project

A release holds the module's source. Where the analyzers changed, the release's commit is also tagged
`checkers/go-analyzers/v<version>`, the tag Go takes a module of a subfolder by: take the newest one, a version of its
own and not the rulebook's. In the project, with its tools in a module file of their own:

```sh
go get -tool -modfile=tools/go.mod github.com/birdtable/rulebook/checkers/go-analyzers/v3/cmd/go-analyzers@v<version>
go vet -vettool="$(go tool -modfile=tools/go.mod -n go-analyzers)" ./...
```

`go get -tool` raises the `go` line of `tools/go.mod` to the module's. Give `go vet` the flags of the rules that need
one.

## Build it here

Run it, from this folder:

```sh
go build -o go-analyzers ./cmd/go-analyzers
./go-analyzers ./...
```

Called with package patterns, the program runs `go vet` with itself as the tool and what `go-analyzers.json` asks. The
file is the one beside the `go.mod` of the folder it is run from, or the one `--config <file>` names before the
patterns. A project writes it itself; a nested module has its own. No folder above is searched, a link is not followed
and a file over 64 KiB is not read.

```json
{"on": ["noassert", "manageddouble"], "flags": {"manageddouble.managed": "example.com/project/store.Store"}}
```

`on` names the analyzers that run, and no other does: at least one, each once. `flags` holds each `<analyzer>.<flag>`
of an analyzer in `on` with its value, and may be empty. The file may hold `build`, which the program does not use. A
key, an analyzer or a flag it does not know, a name that is a flag of `go vet` itself, an empty flag value, a key or a name twice, or anything
after the value is an error, and so is no file: nothing is vetted without it. The run does not pass while an analyzer in
`on` that needs a flag has none, nor with no package to vet or one that does not load. It starts no package driver.
`go vet -vettool="$PWD/go-analyzers" ./...` runs it too, with the flags you give.

As `go vet`'s tool it reads the package go vet hands it and nothing else: no network, no file outside that package (`leakcheck` reads
the `_test.go` files of the package's folder),
and no effect at start-up. `test/` takes the module as a project does, from a repository of its own at the tag
`checkers/go-analyzers/v<version>`, with `go get -tool` and `go vet -vettool`, and holds that a plain `v<version>`
tag is no release of it. Each analyzer's tests plant the finding in `testdata/src/plant` and hold a clean control in
`testdata/src/control`. `surface.txt` lists what the module exports; `go test ./internal/surface` is red when it
differs from the code, and `go test ./internal/surface -update` writes it.
