# TypeScript preset

A project that installs the package `@birdtable/rulebook` (see the [ESLint preset](../../docs/tools/eslint.md#install))
extends `tsconfig.json` from it and sets the module mode itself: `tsconfig.app.json` and
`tsconfig.library.json` are not in an installed release.

```json
{
  "extends": "@birdtable/rulebook/presets/tsc/tsconfig.json",
  "compilerOptions": { "module": "nodenext" },
  "include": ["src"]
}
```

A bundled program sets `"module": "esnext"`, `"moduleResolution": "bundler"` and `"noEmit": true` instead.

## checkJs

The preset leaves `checkJs` unset because TypeScript 6.0.3 takes an unset `allowJs` as true when `checkJs` is on
(`src/compiler/utilities.ts`, the computed `allowJs` option), which would pull every `.js` file under
`include` into the program and, where a project emits, into its output; a project that has JavaScript sets
both itself.
