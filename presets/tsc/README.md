# TypeScript preset

The preset leaves `checkJs` unset because TypeScript 6.0.3 takes an unset `allowJs` as true when `checkJs` is on
(`src/compiler/utilities.ts`, the computed `allowJs` option), which would pull every `.js` file under
`include` into the program and, where a project emits, into its output; a project that has JavaScript sets
both itself.
