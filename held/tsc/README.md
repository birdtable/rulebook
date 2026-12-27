# TypeScript preset

`gragas init` builds the strict core at `.gragas/presets/tsc/tsconfig.json`. A project's `tsconfig.json` extends
that file, with the line gragas prints, and sets the module mode itself.

```json
{
  "extends": "./.gragas/presets/tsc/tsconfig.json",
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
