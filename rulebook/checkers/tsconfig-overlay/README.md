# tsconfig-overlay

Holds `ts.compiler.5`: a project's compiler file extends the shared base and sets only `lib`, `types`, `jsx`,
`paths` and `outDir`.

```sh
node check.mjs --base <what extends names> tsconfig.json [more files]
```

- In `compilerOptions` only those five keys; beside it only `extends`, `include`, `exclude`, `files` and
  `references`, and `$schema` as a string. Any other key is refused by name.
- A key given twice, at any depth, is refused: the compiler reads both.
- `extends` reaches the base: it is the last entry, in the file or down the chain of last entries. Every file
  named by a path (`./`, `../` or rooted) is read and held to the same list. One that cannot be read, or another package, is
  a finding. A `--base` that is itself a path is resolved from where the command runs.
- Comments and trailing commas are read, as the compiler reads them.

It reads files and starts nothing. Exit 0 with no finding, 1 with findings, 2 when a named file cannot be read.
It runs on Node with no dependency.
