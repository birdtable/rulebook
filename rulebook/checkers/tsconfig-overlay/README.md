# tsconfig-overlay

Holds `ts.compiler.5`: a project's compiler file extends the shared base and sets only `lib`, `types`, `jsx`,
`paths` and `outDir`.

```sh
node check.mjs --base <what extends names> tsconfig.json [more files]
```

- The base is the last entry of `extends`, so that it wins. A file may instead extend another of the files
  given, such as a test config that extends the main one.
- A file with `"files": []` and only `references` needs no base.
- Comments and trailing commas are read, as the compiler reads them.

Exit 0 with no finding, 1 with findings, 2 when an input cannot be read. It runs on Node with no dependency.
