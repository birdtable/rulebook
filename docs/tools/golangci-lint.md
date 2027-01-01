# golangci-lint

Shared settings for Go projects, golangci-lint v2 pinned at 2.15.0.

| File | What it is | Who reads it |
|---|---|---|
| `settings.yml` | Kept by hand: the settings alone, with no list of linters and no key the plugin decides. | The golangci-lint plugin, which makes a project's `.golangci.yml` from it and the bindings. |

The reasons behind `settings.yml` are here, in the file's order. A line that starts `per-project:` below
names what only a project knows: its runner, terminal module, adapters, paths helper or layer table. A
project adds it in its own file beside the placed one.

Every ban here names a rule in force at the head of its text, and `checkers/bans.test.mjs` holds that. No test in this repository holds the settings to the rules on libraries or on exclusions.

No import ban is in the settings: each stands as an option of its rule's golangci-lint binding, and gragas writes it into the config.

## Limits in the bindings

Three limits are not in `settings.yml`. Each is an option of its rule's golangci-lint binding, and the plugin writes it into the placed file. A project's own value for one is compared with it: a lower one is stricter, a higher one weaker.

| Linter | Option of the binding | Rule |
|---|---|---|
| dupl | `threshold: 60` | code.duplication.1 (tests excluded below) |
| gocognit | `min-complexity: 20` | code.size.3 (tests excluded below) |
| gocyclo | `min-complexity: 30` | code.idioms.4 |

## Run and findings

These three keys are in the placed `.golangci.yml` and not in `settings.yml`: the plugin decides them.

`issues.max-issues-per-linter`: go.errors.4, gates.plants.10: no cap, so repeats are not hidden.

`issues.uniq-by-line`: gates.plants.10: a second hit on one line still shows.

`linters.default`: errcheck, govet, ineffassign, staticcheck, unused

## depguard

`rules.owner-ui-terminal` (arch.shared.7) and `rules.owner-ui-style` (cli.look.1): terminal libraries only in the shared UI module.

`rules.owner-ui-terminal.files`, `rules.owner-ui-style.files`: per-project: "!**/<shared UI module>/**"

`rules.os-host`: arch.ports.24: no folder imports an operating-system package; the platform libraries hold them.

`rules.os-host.files`: per-project: leave "$all": a product has no host layer. A folder that has not moved its operating-system code yet is spared as "!**/<folder>/**", and each file in it carries a row of the project's exemptions file, which only falls.

`rules.no-os-packages`: No file names the system packages, tests included; a program asks go-proc, go-files and the standard library for what they hold. A file still on it is excluded by path in the project's overrides, each with the row that removes it.

`rules.no-syscall`: arch.ports.24: no syscall import, with one use left to a test and to the host layer: syscall.SIGTERM as a value of signal.Notify, signal.NotifyContext or signal.Ignore (portable std: Go delivers it on Windows for close, logoff and shutdown). The forbidigo row below refuses every other syscall name, in the files this slot spares too.

`rules.no-syscall.files`: per-project: the host folders of the project, as "!**/<folder>/**"; a product with no host layer names none.

`rules.no-di`: arch.ports.11: wire by hand in the entry point.

`rules.no-assert`: go.style.5: tests use the standard testing package only; no assertion library.

`rules.no-mocks`: tests.doubles.2: no mock library; a fake is written by hand.

No depguard rule here holds go.logging.1's ban on the standard `log` package in a daemon's folders, or gates.own-rules.6: only a project knows those folders. A project that wants either ban adds a depguard rule of its own name in `project.yml`, with the `files` it reads.

`rules`: per-project (arch.layers.2, arch.layers.5, arch.layers.7, arch.layers.9, arch.ports.1, arch.ports.2, arch.ports.8): the layer and port rows are rendered from the project's layer table, never written here. arch.shared.8: the ban on each shared primitive's import outside its owner is rendered from the project's shared registry, never written here.

## errcheck

`check-type-assertions`: go.errors.1, go.errors.3 (tests excluded below)

## exhaustive

`default-signifies-exhaustive`: code.idioms.3 (tests excluded below)

## forbidigo

`analyze-types`: go.errors.3, go.concurrency.1, cli.config.3, cli.output.2

`exclude-godoc-examples`: true by default, which skips every ban inside an Example and the whole of a test file that holds one Example alone

`forbid [^exec\.(Command|CommandContext)$]`: cli.process.1: starting a program is the call, not the os/exec import (exec.LookPath starts nothing and is std's own answer for a name on PATH); the runner's files, and a project's others, are spared below.

`forbid [^exec\.Cmd$]`: a literal &exec.Cmd{...} then .Run() starts a program with neither call

`forbid [^syscall\.\w+$]`: arch.ports.24, go.concurrency.4: every syscall name is refused, the files that may import syscall included. The one use left is syscall.SIGTERM as a value of signal.Notify, signal.NotifyContext or signal.Ignore: forbidigo reads a name and not the call around it, so the exclusion at the end of this file spares a line that is only that call. os/signal and the portable path calls stay allowed.

`forbid [^os\.(Getuid|Geteuid|Getgid|Getegid|Getgroups|Chown|Lchown|Root\.Chown|Root\.Lchown)$]`: arch.ports.24: the identity and ownership calls of os mean a different thing on each system (Windows answers -1, or no support), so a product asks go-files and go-proc, which hold what differs.

`forbid`: arch.shared.8: the ban on each shared primitive's call outside its owner is rendered from the project's shared registry, never written here.

`forbid`: per-project (cli.errors.2, cli.look.4, cli.look.5, cli.output.5): the shared UI module's literals and constructors, for example ^ui\.(Ending|Refusal)$, ^lipgloss\.Style\.(Padding|Margin|Width)$, flag definitions of the module's flag names.

`forbid`: per-project (arch.ports.6, arch.shared.8, cli.config.2): sibling names, shared exports and config decodes named in rule data.

## gocritic

`disable-all`: code.comments.3: commentedOutCode only.

## gomoddirectives

`replace-local`: go.layout.3: no replace lines at all.

`toolchain-pattern`: a toolchain line names a release, which has its patch. The go line is not checked: no rule asks for a patch there, and `go 1.27` is right.

## gosec

`config`: supply.scans.3: every rule runs, G201, G202, G204 and G404 among them, and no includes or excludes list narrows it; an exclusion below names its rule ids, its paths and its reason.

`config.global.nosec`: cli.process.1, gates.exemptions.1: a #nosec comment silences nothing; a suppression is a nolint with its reason, counted.

G703 (a path from outside reaches a file function) stays on in every file, `main.go` too: gosec cannot tell a path typed on a command line from one in a request, and a small service has its handler in that file. Write it so that it passes:

- A program that reads files of one folder opens the folder and reads through it: `root, err := os.OpenRoot(".")`, then `root.ReadFile(name)`. `..`, an absolute path and a link that leaves the folder are refused.
- A program that has to open any file its caller names takes `//nolint:gosec` on that line, with the reason that the path is the caller's own command line and that the program runs with the caller's rights. It is counted like every other. Not for a program that a server starts, or that has more rights than its caller.

These quiet gosec and confine nothing: `os.OpenRoot(filepath.Dir(p))` with `filepath.Base(p)`, where whoever gives the path picks the folder; `filepath.Rel`, whose answer can begin with `..`; and `filepath.Clean`, which quiets G304 alone.

## govet

`enable [waitgroup]`: go.concurrency.2 (on top of the default analyzers, code.format.2)

## iface

`enable`: arch.ports.10

## interfacebloat

`max`: go.style.1

## nolintlint

`allow-unused`: gates.exemptions.1, gates.exemptions.2

## paralleltest

`ignore-missing`: go.cycle.2, tests.runners.4: a test that runs alone is written //nolint:paralleltest // serial: <the process state it needs>; the project's suppression list holds the text, since nolintlint cannot.

## revive

`rules [early-return].name`: code.idioms.1

`rules [indent-error-flow].name`: code.idioms.1

`rules [exported].name`: code.naming.1 (stutter check on), code.comments.4

`rules [var-naming].name`: code.naming.1

`rules [package-naming].name`: arch.structure.7

`rules [argument-limit].name`: code.size.4

`rules [deep-exit].name`: go.errors.4

`rules [datarace].name`: go.concurrency.2

`rules [waitgroup-by-value].name`: go.concurrency.2

`rules [forbidden-call-in-wg-go].name`: go.concurrency.2

## sloglint

`no-global`: go.logging.1, go.logging.2

## thelper

`test`: go.style.5: a helper calls t.Helper first. Where the testing value sits in the parameters and what it is named are not the rule.

## staticcheck

`checks`: code.format.2: all groups, the non-default ST checks off except ST1003, which code.naming.1 asks for. ST1005 stays on (go.errors.5 is not ruled yet; a project that keeps sentence-style errors excludes it).

## Exclusions

`presets`: code.comments.4: no exclusion presets, so the comments preset stays off.

`generated`: cli.process.1, gates.exemptions.1: a generated-file header silences no linter; golangci-lint v2 reads one loosely by default and drops the whole file. A suppression is a nolint with its reason, counted.

`rules [_test\.go$]`: go.errors.1, code.idioms.3, code.size.3, code.duplication.1: non-test code only; a test's table of cases repeats by design. supply.scans.3: a test reads and writes its own temp folders and testdata, builds its inputs from planted values, and plants credential-shaped strings that the secret scan reads with every file; G104 is errcheck's, as above.

`rules [(^|/)cmd/|^main\.go$|_test\.go$]`: go.errors.3, go.errors.4: main and tests may panic and exit. A `main.go` at the git root counts as main; revive's deep-exit still refuses an exit outside `func main` and `init` there.

`rules [(^|/)cmd/(.*/)?main\.go$|^main\.go$|_test\.go$]`: go.concurrency.1: a root context is made in main and in tests. A `main.go` under `cmd/` or at the git root counts as main; any other is the project's own exemption, with its reason.

`rules [(^|/)cmd/[^/]+/main\.go$|^main\.go$|(^|/)internal/config/[^/]+\.go$|_test\.go$]`: cli.config.3: the config package and main read the environment; only the config package's own files, not a package below it. A test reads it with std.

`rules [(^|/)cmd/[^/]+/main\.go$|^main\.go$|(^|/)internal/config/[^/]+\.go$|_test\.go$]`: per-project: add the terminal module path.

`rules [_test\.go$]`: cli.process.1: a test starts the programs it tests with std; the runner's own files and a project's other callers are named here.

`rules [arch\.ports\.24, go\.concurrency\.4: no syscall name]`: arch.ports.24, go.concurrency.4: syscall.SIGTERM as a value of signal.Notify, signal.NotifyContext or signal.Ignore. The source is the whole line, so a second name, a statement after a ";" or a call split over lines stays a finding.

`rules [(^|/)cmd/[^/]+/main\.go$|^main\.go$]`: per-project: the runner package's files, as one rule each:

```yaml
  - path: (^|/)<runner package>/[^/]+\.go$
    linters: [forbidigo]
    text: "cli\\.process\\.1: a program starts through the runner"
```

`rules [(^|/)cmd/[^/]+/main\.go$|^main\.go$]`: cli.errors.3: main wires the process streams into run.

`rules [(^|/)cmd/[^/]+/main\.go$|^main\.go$]`: per-project: add the terminal module path.

`rules [(^|/)cmd/|(^|/)internal/cli/]`: cli.output.2: only the command path is checked: cmd/ and the command tree under internal/cli/.

`rules [(^|/)cmd/|(^|/)internal/cli/]`: per-project: add the root command file.

`rules [_test\.go$]`: tests.admission.5, tests.isolation.6: test files only.

`rules [ST1005: error strings should not end with punctuation]`: go.errors.5: a message that ends by naming the path `..` or `refs/...` ends in a name, not in punctuation. The source is the line, so it holds only where the message's closing quote is on the line reported.
