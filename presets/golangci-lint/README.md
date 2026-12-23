# golangci-lint

Shared settings for Go projects, golangci-lint v2 pinned at 2.15.0.

| File | What it is | Who reads it |
|---|---|---|
| `.golangci.yml` | Kept by hand: the linters, their settings and no cap on findings. | A Go project, and `.github/ci/pairs-tools.sh`. |
| `golangci.json` | Written by gragas: the linters the book binds, with no settings. | gragas, which holds it to the bindings. |
| `settings.json` | The settings alone, with no list of linters and no key the plugin decides. | The golangci-lint plugin from 4.0.0. The book pins 3.1.0, which reads no input. |

JSON holds no comment, so the reasons behind `settings.json` are here, in the file's order. A change to a
setting is made in `.golangci.yml` and `settings.json`.

A project's own `.golangci.yml` is made from the one here and its `lint/project.yml`. The
`# slot <name> begin` and `# slot <name> end` lines mark what a project may replace, and the project file maps
each slot's name to its text. A line that starts `per-project:` below names what only a project knows: its
runner, terminal module, adapters, paths helper or layer table. A project fills it in its slots.

No test in this repository holds the settings to the register of libraries or to the rules on exclusions.

## Run and findings

These three keys are in `.golangci.yml` and not in `settings.json`: the plugin decides them.

`issues.max-issues-per-linter`: go.errors.4, gates.plants.10: no cap, so repeats are not hidden.

`issues.uniq-by-line`: gates.plants.10: a second hit on one line still shows.

`linters.default`: errcheck, govet, ineffassign, staticcheck, unused

## depguard

`rules.cli-flags`: cli.config.7: flag parsing lives in cmd/ and the command packages only.

`rules.cli-flags.deny`: per-project: also "!**/<command package>/**"

`rules.owner-ui`: cli.look.1, arch.shared.7: terminal libraries only in the shared UI module.

`rules.owner-ui.deny`: per-project: "!**/<shared UI module>/**"

`rules.os-host`: arch.ports.24: no folder imports an operating-system package; the platform libraries hold them.

`rules.os-host.deny`: per-project: leave "$all": a product has no host layer. A folder that has not moved its operating-system code yet is spared as "!**/<folder>/**", and each file in it carries a row of the project's exemptions file, which only falls.

`rules.no-os-packages`: No file names the system packages, tests included; a program asks go-proc, go-files and the standard library for what they hold. A file still on it is excluded by path in the project's overrides, each with the row that removes it.

`rules.no-syscall`: arch.ports.24: no syscall import, with one use left to a test and to the host layer: syscall.SIGTERM as a value of signal.Notify, signal.NotifyContext or signal.Ignore (portable std: Go delivers it on Windows for close, logoff and shutdown). The forbidigo row below refuses every other syscall name, in the files this slot spares too.

`rules.no-syscall.deny`: per-project: the host folders of the project, as "!**/<folder>/**"; a product with no host layer names none.

`rules.no-di`: arch.ports.11: wire by hand in the entry point.

`rules.no-assert`: go.style.5: tests use the standard testing package only; no assertion library.

`rules.no-mocks`: tests.doubles.2: no mock library; a fake is written by hand.

`rules.lib-yaml`: supply.intake.6: the register of libraries (rulebook/lang/go/libraries.yaml) names one library a job. Each chosen row whose ban names depguard is a rule here, lib-<row>, written by hand: each import the row denies, with the why of the module it replaces (or the row's ban.note where it replaces none) and the row's library. These rules follow the register. A project spares the package a row allows in that row's slot, for example "!**/<the one editing package>/**".

`rules.no-std-log`: go.logging.1, daemon kind only: the standard `log` package is denied in the daemon folders. A project names them in the `no-std-log` slot, for example `files: ["**/internal/daemon/**"]`. The entry shipped there, `no-daemon-folder-named`, is no Go file's path, so the row reads no file until the slot is filled: a daemon whose project never fills the slot is unchecked. The denied name is `log$`, the package alone, because depguard reads `log` as a prefix that `log/slog` has too.

`rules`: per-project (arch.layers.2, arch.layers.5, arch.layers.7, arch.layers.9, arch.ports.1, arch.ports.2, arch.ports.8): the layer and port rows are rendered from the project's layer table, never written here. arch.shared.8: the ban on each shared primitive's import outside its owner is rendered from the project's shared registry, never written here.

## dupl

`threshold`: code.duplication.1

## errcheck

`check-type-assertions`: go.errors.1, go.errors.3 (tests excluded below)

## exhaustive

`default-signifies-exhaustive`: code.idioms.3 (tests excluded below)

## forbidigo

`analyze-types`: go.errors.3, go.concurrency.1, cli.config.3, cli.output.2, tests.isolation.6

`exclude-godoc-examples`: true by default, which skips every ban inside an Example and the whole of a test file that holds one Example alone

`forbid [^exec\.(Command|CommandContext)$]`: cli.process.1: starting a program is the call, not the os/exec import (exec.LookPath starts nothing and is std's own answer for a name on PATH); the runner's files, and a project's others, are spared below.

`forbid [^exec\.Cmd$]`: a literal &exec.Cmd{...} then .Run() starts a program with neither call

`forbid [^syscall\.\w+$]`: arch.ports.24, go.concurrency.4: every syscall name is refused, the files that may import syscall included. The one use left is syscall.SIGTERM as a value of signal.Notify, signal.NotifyContext or signal.Ignore: forbidigo reads a name and not the call around it, so the exclusion at the end of this file spares a line that is only that call. os/signal and the portable path calls stay allowed.

`forbid [^syscall\.Umask$]`: supply.intake.6: each call a chosen row of the register of libraries forbids, where its ban names forbidigo, written by hand with the row's job and its library. They follow the register.

`forbid [^os\.(Getuid|Geteuid|Getgid|Getegid|Getgroups|Chown|Lchown|Root\.Chown|Root\.Lchown)$]`: arch.ports.24: the identity and ownership calls of os mean a different thing on each system (Windows answers -1, or no support), so a product asks go-files and go-proc, which hold what differs.

`forbid`: arch.shared.8: the ban on each shared primitive's call outside its owner is rendered from the project's shared registry, never written here.

`forbid`: per-project (cli.errors.2, cli.look.4, cli.look.5, cli.output.5): the shared UI module's literals and constructors, for example ^ui\.(Ending|Refusal)$, ^lipgloss\.Style\.(Padding|Margin|Width)$, flag definitions of the module's flag names.

`forbid`: per-project (arch.ports.6, arch.shared.8, cli.config.2): sibling names, shared exports and config decodes named in rule data.

## gocognit

`min-complexity`: code.size.3 (tests excluded below)

## gocritic

`disable-all`: code.comments.3: commentedOutCode only.

## gocyclo

`min-complexity`: code.idioms.4

## gomoddirectives

`replace-local`: go.layout.3: no replace lines at all.

`go-version-pattern`: go.cycle.3: the go line and the toolchain line name a release to the patch, so a build says which Go it ran on; a bare 1.27 or a toolchain with no patch fails.

## gomodguard_v2

`blocked`: supply.intake.6: a module a chosen row of the register of libraries replaces and bans is refused in go.mod, with the row's why as the reason and the row's own module as the one to use. The rows follow the register. A repo's own blocked modules go in its own .golangci.yml, never here.

The blocked modules, by the row of `rulebook/lang/go/libraries.yaml` that replaces them:

| Row | Modules |
|---|---|
| `json-schema` | `github.com/kaptinlin/jsonschema`, `github.com/google/jsonschema-go`, `cuelang.org/go` |
| `version-and-semver` | `github.com/carlmjohnson/versioninfo`, `github.com/caarlos0/go-version` |
| `command-tree` | `github.com/alecthomas/kong`, `github.com/hashicorp/cli` |
| `ansi-text` | `github.com/acarl005/stripansi`, `github.com/muesli/reflow`, `github.com/muesli/cancelreader` |
| `forms-and-live-ui` | `github.com/AlecAivazis/survey`, `github.com/manifoldco/promptui`, `github.com/walles/moor`, `github.com/jackdoe/go-pager` |
| `log` | `github.com/lmittmann/tint` |
| `shell-quote` | `github.com/kballard/go-shellquote` |
| `confine-to-folder` | `github.com/cyphar/filepath-securejoin`, `github.com/google/safeopen`, `github.com/containerd/continuity` |
| `path-lock` | `github.com/alexflint/go-filemutex`, `github.com/juju/fslock`, `github.com/nightlyone/lockfile` |
| `app-folders` | `github.com/adrg/xdg`, `github.com/kirsle/configdir` |
| `machine-facts` | `github.com/mackerelio/go-osstat`, `github.com/prometheus/procfs`, `github.com/elastic/go-sysinfo`, `go.uber.org/automaxprocs` |
| `login-service` | `github.com/kardianos/service`, `howett.net/plist`, `github.com/takama/daemon` |
| `sandbox` | `github.com/elastic/go-seccomp-bpf`, `github.com/seccomp/libseccomp-golang`, `github.com/criyle/go-sandbox`, `github.com/tailscale/wf` |
| `unix-socket-listen` | `github.com/cloudflare/tableflip`, `github.com/ory/graceful`, `github.com/pseidemann/finish`, `github.com/libp2p/go-socket-activation` |
| `peer-identity` | `github.com/tailscale/peercred`, `github.com/natefinch/npipe` |
| `epub-and-crawl` | `github.com/raitucarp/epub` |
| `std-synctest` | `github.com/benbjohnson/clock`, `github.com/jonboulle/clockwork`, `github.com/coder/quartz` |

`blocked`: per-project (supply.intake.11): a module its owner has retired, with the module that takes its place; the path is the project's, never written here.

## gosec

`config`: supply.scans.3: every rule runs, G201, G202, G204 and G404 among them, and no includes or excludes list narrows it; an exclusion below names its rule ids, its paths and its reason.

`config.global.nosec`: cli.process.1, gates.exemptions.1: a #nosec comment silences nothing; a suppression is a nolint with its reason, counted.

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

`rules [(^|/)cmd/|_test\.go$]`: go.errors.3, go.errors.4: main and tests may panic and exit.

`rules [(^|/)cmd/[^/]+/main\.go$|_test\.go$]`: go.concurrency.1: a root context is made in main and in tests.

`rules [(^|/)cmd/[^/]+/main\.go$|(^|/)internal/config/[^/]+\.go$|_test\.go$]`: cli.config.3: the config package and main read the environment; only the config package's own files, not a package below it. A test reads it with std.

`rules [(^|/)cmd/[^/]+/main\.go$|(^|/)internal/config/[^/]+\.go$|_test\.go$]`: per-project: add the terminal module path.

`rules [_test\.go$]`: cli.process.1: a test starts the programs it tests with std; the runner's own files and a project's other callers are named here.

`rules [arch\.ports\.24, go\.concurrency\.4: no syscall name]`: arch.ports.24, go.concurrency.4: syscall.SIGTERM as a value of signal.Notify, signal.NotifyContext or signal.Ignore. The source is the whole line, so a second name, a statement after a ";" or a call split over lines stays a finding.

`rules [(^|/)cmd/[^/]+/main\.go$]`: per-project: the runner package's files, as one rule each:

```yaml
  - path: (^|/)<runner package>/[^/]+\.go$
    linters: [forbidigo]
    text: "cli\\.process\\.1: a program starts through the runner"
```

`rules [(^|/)cmd/[^/]+/main\.go$]`: cli.errors.3: main wires the process streams into run.

`rules [(^|/)cmd/[^/]+/main\.go$]`: per-project: add the terminal module path.

`rules [(^|/)cmd/|(^|/)internal/cli/]`: cli.output.2: only the command path is checked: cmd/ and the command tree under internal/cli/.

`rules [(^|/)cmd/|(^|/)internal/cli/]`: per-project: add the root command file.

`rules [_test\.go$]`: tests.admission.5, tests.isolation.6: test files only.
