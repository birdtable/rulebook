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
| `tables` | the tables with a row per package (a list) |
| `generatedFiles` | the list of generated files |
| `readerNames` | the file of the names of the provider's known readers, one a line, `#` for a comment |
| `shipped` | the patterns of what the provider ships: code, examples, config (a list) |
| `foreignNames` | the file of the names shipped source may not hold: managed programs, a provider's words |
| `fakes`, `platformWords` | the patterns of the ports' fake, and the file of one platform's words |
| `sharedSources`, `productWords` | the patterns of the shared module, and the file of program and domain words |
| `sharedParts`, `listing` | the patterns of the shared parts' folders, and the file with a line a part |
| `ownerFile` | a shared source's JSON: `owner`, `home`, `version`, `ask`, `response` |
| `raceRuns` | the patterns of the files that hold the race run: a Makefile, a workflow |
| `slots`, `entryPoints` | the patterns of the registry packages' folders, and of the files that may register |
| `brandNames`, `brandedSources`, `brandConfig` | the file of brand literals, the sources to read, the one file that holds them |
| `programNames`, `infraSources`, `programNameHome` | the file of the program's name, the infrastructure sources, the one file that writes it |
| `binaries`, `closures` | the patterns of the binaries' main folders, and JSON: folder to its allow file |
| `dataFiles`, `dataSchemas` | the patterns of the data files (a list), and JSON: pattern to its schema file |

`arch-decisions-2`, `arch-structure-1` and `arch-structure-2` are not judged where a source file is passed over now,
by `skipped` or `sources`, that the settings at the merge base read; nor, for the first two, where `forbidden` lost a
name that a folder bears.
Nor where a place the settings at the merge base named is named no more: `modules`, `manifests`, `records` or
`generatedFiles` for `arch-decisions-2`, `doors` for `arch-structure-1`, `parts`, `registries` or `catalogue` for
`arch-structure-2`, `lists` for `arch-structure-9`; nor, for `arch-structure-2`, where `rowParts` lost a part.

## daemon-lifecycle-4

Red: a tracked file whose own name starts with `.` or `_`, in a folder of place `embedded-pages`, that a `go:embed` line
takes: with `all:` over the folder or one that holds it, or without it by a pattern that matches the file itself
(`dist/*`, `dist/.gitkeep`). A line covers a named folder where its pattern names the folder or one above it, or
matches a tracked file in it. Not judged: no place named, no Go file, an `all:` pattern with a wildcard over a page
folder, and a named folder that no `go:embed` line covers.

A page is told by the place alone: an embed of a folder the place does not name is never red. It also misses a
placeholder whose name starts with neither `.` nor `_` (it compiles without `all:`), and it flags a built file of
such a name that the tree tracks.

## Misses

- `store-schemas-1` does not validate a data file against its schema: that needs a JSON Schema validator built
  in, and none is. It reads JSON and JSONL; another form is not judged. Object schemas are looked for under
  `properties`, `patternProperties`, `$defs`, `definitions`, `items`, `prefixItems`, `anyOf`, `oneOf` and
  `additionalProperties`, not under `allOf` or the conditions, and a `$ref` to another file is not followed. A
  placeholder is declared by the `placeholders` option, its whole text. `%s`, `$name`, `{0}`, `{ name }` and ICU forms
  with a comma are not seen, a branch of `anyOf` under a parent closed by `unevaluatedProperties` is still found
  open, and a change that adds to the option is not compared with the merge base.
- `arch-ports-16` reads `<package folder>.Register(` as text: an import under another name and a generic call with
  type arguments are not seen.
- `go-concurrency-6` takes a test file with `goleak.` for the leak check and any `-race` for the race run; it does not
  see where the run is wired.
- The word lists (`arch-ports-2`, `arch-ports-17`, `arch-shared-2`) find whole words only, in files that are not
  tests. A word the list does not hold passes.
- `service-contract-18` finds a listed name as a whole word in the shipped files: a name not on the list, one written
  inside a longer word (`HubClient`), and a provider that reads a reader's code or tests are not seen.
- Any decision record with status ruled that the change adds or edits passes it, whether or not it names the new module.
- A new dependency edge inside an old module, and a new concern that adds no folder, are not seen.
- A declared dependency list is not compared with the imports: that needs a parser.
- A test or a story is asked of an owner, not of each module; a story only where the owner holds a component file.
- A part's example is a file with "example" or ".stories." in its name.
- Prose in a table is a text of more than `words` words.
- A requirement `go.mod` marks indirect, and a `replace` by a folder, are passed over.
  A `replace` of a module that was there only as indirect counts it as new.

`optionalDependencies` and `devDependencies` are not read. A row taken out of `lists`, `template` or `stack` is not
compared, nor is what the change writes in a `lists`, `doors`, `catalogue` or `generatedFiles` file, nor `message`,
which the job writes.
