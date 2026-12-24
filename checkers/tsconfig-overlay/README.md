# tsconfig-overlay

Holds `ts.compiler.5`: a project's compiler file extends the shared base and sets only `lib`, `types`, `paths`,
`jsx`, `jsxImportSource`, `outDir`, `rootDir`, `declarationDir` and `tsBuildInfoFile`.

```sh
node check.mjs --base <what extends names> tsconfig.json [more files]
```

- In `compilerOptions` only those nine keys; beside it only `extends`, `include`, `exclude`, `files` and
  `references`, and `$schema` as a string. Any other key is refused by name.
- A key given twice, at any depth, is refused: the compiler reads both.
- `extends` reaches the base: it is the last entry, in the file or down the chain of last entries. Every file
  named by a path (`./`, `../` or rooted) is read and held to the same list. One that cannot be read, or another package, is
  a finding, and so is a path with a backslash or a slash at its end. A `--base` that is itself a path is resolved from where the command runs.
- Comments and trailing commas are read, as the compiler reads them.

The check is there to stop a setting loosened by mistake or in a merge. It is no guard against a project's own
owner, who can take it out. A further odd spelling the checker reads otherwise than the compiler is therefore an
ordinary fix: a row in the table of `against-compiler/compiler.test.mjs`, which compares the two readings.

It reads files and starts nothing. Exit 0 with no finding, 1 with findings, 2 when a named file cannot be read.
It runs on Node with no dependency; only the comparison with the compiler needs typescript.
