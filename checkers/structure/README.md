# structure

The rulebook's checks of a project's folders, owners, lists and dependencies. `check(input)` returns `findings` and
`notJudged`; it reads only its input. An unfilled place, an input with nothing to judge or a file in another form is
`notJudged` with the reason, never a pass. Records are JSON.

| Place | Is |
| --- | --- |
| `embedded-pages` | the folders a built page is embedded from (a list) |
| `modules` | the patterns of the module folders (a list) |
| `manifests` | the manifests: `go.mod` or `package.json` (a list) |
| `records` | the folder of decision records |
| `owners` | pattern to owner |
| `shared` | `own` (the project's module paths) and `modules` with their owners |
| `doors` | the doors a new folder can come through |
| `message` | the change's message: a file the job writes, handed over in the entry's `made` under this name |
| `registries` | the lists of rule rows, one JSON row a line (a list) |
| `parts`, `catalogue` | the patterns of part folders (a list), and the file naming each |
| `parameters` | `kind`, `framework` and `exceptions` |
| `stack` | the packages each kind may require |
| `template` | `required` folders, and in `places` the names a folder may hold |
| `lists` | `file`, `folder`, `generated` for each declared list |
| `shared-packages` | the patterns of the shared package or part folders (a list) |
| `consumers` | the patterns of the folders that count as one consumer each (a list) |
| `shared-exempt` | the shared folders that pass the consumer count: testkit, generated, for outside readers (a list) |
| `tables` | the tables with a row per package (a list) |
| `generatedFiles` | the list of generated files |

## daemon-lifecycle-4

Red: a tracked file whose own name starts with `.` or `_`, in a folder of place `embedded-pages`, that a `go:embed` line
takes: with `all:` over the folder or one that holds it, or without it by a pattern that matches the file itself
(`dist/*`, `dist/.gitkeep`). No `go:embed` line at all, with no place named, is clean once a Go file was read. Not
judged: no place named, no Go file, an `all:` pattern with a wildcard over a page folder, and a named folder that no
`go:embed` line covers.

A page is told by the place alone: an embed of a folder the place does not name is never red. It also misses a
placeholder whose name starts with neither `.` nor `_` (it compiles without `all:`), and it flags a built file of
such a name that the tree tracks.

## Misses

- arch.shared.10: that a package holds one concern and no single surface's rule is not seen. Consumers are read from the
  import report (`made.boundaries`); a test file is none, and the `fanIn` option sets the number (2). An owner of any
  one file of the folder names the folder's owner. A line in the listing is the folder's path.
- Any decision record with status ruled that the change adds or edits passes it, whether or not it names the new module.
- A new dependency edge inside an old module, and a new concern that adds no folder, are not seen.
- A declared dependency list is not compared with the imports: that needs a parser.
- A test or a story is asked of an owner, not of each module; a story only where the owner holds a component file.
- A part's example is a file with "example" or ".stories." in its name.
- Prose in a table is a text of more than `words` words.
