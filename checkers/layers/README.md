# layers

The rulebook's checks of a project's declared layers and modules against its paths and imports. `check(input)`
returns `findings` and `notJudged`; it reads only its input. An unfilled place, an input with nothing to judge
or a file in another form is `notJudged` with the reason, never a pass.

No source file is read. The imports come from the entry's `made.boundaries`, a report the job writes with the
boundary tool it runs:

```
{"layers": [the layers the tool enforces], "files": {path it parsed: [tracked path or package name]}}
```

A language the report does not cover is not judged.

`report.mjs` makes that report from dependency-cruiser's JSON and `go list -json ./...`: the job runs the tools
and calls `layerReport`, and names it `made_by` "the layer report, from dependency-cruiser's JSON and go list
-json over the tracked tree". The tools' own JSON stays in the job. The fields it reads are held to
`src/schema/cruise-result.schema.json` of dependency-cruiser 18.9.0 and to `go help list` of Go 1.27.4.

The report also names the `commit` it was made at, `clean` and the tools' `versions`. The checks here read
none of the three: whoever judges holds `commit` to the commit it judges, and otherwise hands in no report.

Layers are read only from a cruise the caller marks `projectRules`, one that ran with the project's own boundary
rules. With none the report has no `layers`, arch.layers.2 is not judged, and `files` stands for the other checks.
With some marked and some not, `unread` names the unmarked folders, and a layer not held that has a file in one is
not judged.
A cruise without `tsPreCompilationDeps`, or with an option that leaves imports out, gives no report.

- A TypeScript or JavaScript layer is held only where rules of severity error, each with a `from.path` and a
  `to` that is not empty, cover every file of it.
- No Go layer is held: what forbids a Go import is not read. So arch.layers.2 is not counted for Go.
- A file the tools say nothing of is not in the report: `.astro`, `.vue` and `.svelte`, a build-tagged Go file,
  and a script with an import the tool could not resolve.

| Place | Is |
| --- | --- |
| `layers` | layer name to its path patterns; `dir/**` and `dir/...` are a folder and everything below it |
| `module-manifests` | the module manifests; a module is the folder of one, named as the folder |
| `composition` | the file that puts the program together |
| `module-graph` | JSON, `modules`: the names of the modules the program composes; for arch.layers.8 also `edges`, a list of `[from, to]` module names, and `foundation`, the names of the foundation modules, every other being business |
| `changes` | the gate-change records, JSON with the list `changes`: a new edge's record is `{"adds": "from -> to"}` |
| `app-shell`, `app-router` | the app shell's files, and those of its router |
| `module-entries`, `module-pages` | the modules' public entries, and their pages |
| `domain-modules` | the patterns of the domain folders, listed as data |
| `layers.core`, `layers.entry` | the core layer and the entry layer; the `core-layer` and `entry-layer` options rename them |
| `manifests` | the manifests: `go.mod` or `package.json` |
| `library-adapters` | library to the patterns of its adapter |
| `port-files`, `target-architecture` | the files that declare ports, and the target architecture document |

## Misses

- arch.ports.1: the rule allows only pure packages and packages named as pure; this looks for a list of impure ones,
  the `impure` option and the libraries of `library-adapters`, so a package on neither list passes. `path/filepath`
  is mostly pure and is not on the list, though it can walk the disk. An import from the core of another layer's file, a runtime global
  that needs no import, and an operating-system file are not seen. `net` and `os` are whole names.
- arch.ports.6, arch.ports.15: a module that only a `replace` line of `go.mod` brings in is not seen: code imports the
  old name.
- arch.ports.6: external programs, the names and paths an adapter declares, and the test with its allow list are not
  seen. A row whose patterns take two folders is two adapters and passes. A library in `devDependencies` or only an
  indirect requirement of `go.mod` needs no row.
- arch.layers.5: a relative path that goes to a public entry across modules passes, and what that entry re-exports
  is not read. A test helper entry is not told apart. Code under no module manifest is in no module.
- arch.layers.8: it judges from 6 modules on, the `graph-binds-from` option. A declared edge that no import uses
  passes, so a declared list is not held equal to the imports. A file under no module manifest is in no module,
  and a package name the report does not resolve to a tracked file is no edge. Test files are not read. That
  the commit's message names a new edge is not read: the record is. A record is known by its `adds` alone. Where the graph file is not at the merge base,
  or declares no `edges` there, no edge is told as new: a note says so.
- store.seams.1: only the clients of the `storage-clients` option. A file or socket opened directly is not seen.
- arch.ports.1, arch.ports.6, arch.layers.5, store.seams.1: files of the `tests` option are not read.
- arch.layers.14: a family written one row a package (`src/pkg/a`, `src/pkg/b`, no `src/pkg/**`) passes, though
  a new member is then a new line in the table.
- arch.layers.3: only the file kinds of the `sources` option are source, and nothing under a folder of the
  `skipped` option (`generated`, `node_modules`, `testdata`, `vendor`) is placed in a layer.
- arch.ports.6, arch.ports.15: a row of `library-adapters` that takes in more than at the merge base is said as not
  judged. Only the same pattern, or one under a `folder/**` the old row had, is told as no more: another narrowing
  written as a new pattern is said too.
- arch.ports.15: that the port an adapter is on exists is not held: a row in `library-adapters` is enough. A
  library added to `devDependencies`, or only as an indirect requirement of `go.mod`, is not seen.
- arch.ports.15: a port is new where its file is; a port added to an old file is not seen. A section is a
  heading with the file's name. That the document had the section before the code is not seen.
- arch.ports.8: that the file under the ports folder declares an interface is not seen, and UI that reaches
  across through a slot is not told from one that does not.
- arch.ports.13: that the shell holds no module logic is judged by its imports alone. In Go, that main wires
  every package by hand in one place is not seen.
- arch.layers.14: patterns of two rows that overlap are left to arch.layers.3, which names the files they share.
- arch.layers.2: that a lint rule forbids anything that matters for the layer is not read, only that it forbids
  something from each of its files. A repository test that holds a layer is not seen.
- In Go, a finding over an import names the package's folder, since any file of it may hold the import.
- The report is taken as true: a tool that lists a file and drops an import of it is not caught.
