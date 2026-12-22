# ESLint preset

`eslint.config.js` is generated from the rulebook by `gragas preset`. It holds rule entries only. A project
registers the plugins the keys name, among them `check-file` (eslint-plugin-check-file) and `vitest`
(@vitest/eslint-plugin), and a parser for TypeScript.

## The recommended sets

`ts.lint.5` has the config extend `@eslint/js` 10.0.1 recommended and typescript-eslint 8.66.0
`strictTypeChecked`, every rule an error. The rule is new, so it is proposed, and `gragas` puts no entry of a
proposed rule in the preset: until a release promotes it, `eslint.config.js` holds only the entries it took
from other rules. A project that wants the two sets before then adds `js.configs.recommended` and
`tseslint.configs.strictTypeChecked` to its own config, ahead of `preset`.

## The lines around the entries

The preset holds rule entries only, so a project adds these to its own flat config. They hold
`ts.lint-config.5` to `.8`: tests are linted without type information and without the function-length and
non-null rules, plain scripts get the runtime's globals, root config files parse, and generated folders are not
linted. They also need the `globals` package.

```js
import js from "@eslint/js";
import globals from "globals";
import tseslint from "typescript-eslint";

import preset from "./presets/eslint.config.js"; // your copy of the preset

const tests = ["**/*.test.{ts,tsx}"];
const scripts = ["**/*.{js,mjs,cjs}"];

export default [
  { ignores: ["**/dist/**", "**/coverage/**", "**/.cache/**", "**/.sst/**", "**/cdk.out/**", "**/*.gen.ts"] },
  { plugins: { "@typescript-eslint": tseslint.plugin } },
  {
    files: ["**/*.{ts,tsx,mts,cts}"],
    languageOptions: {
      parser: tseslint.parser,
      parserOptions: { projectService: { allowDefaultProject: ["*.config.ts"] }, tsconfigRootDir: import.meta.dirname },
    },
  },
  preset,
  { files: tests, ...tseslint.configs.disableTypeChecked },
  { files: tests, rules: { "max-lines-per-function": "off", "@typescript-eslint/no-non-null-assertion": "off" } },
  { files: scripts, ...tseslint.configs.disableTypeChecked },
  { files: scripts, languageOptions: { globals: globals.node }, rules: js.configs.recommended.rules },
];
```

`allowDefaultProject` takes the root config files the compiler's `include` leaves out. Add the project's own
build, coverage, infrastructure and generated paths to `ignores`.

## Lower limits a project declares

The preset holds the book's own defaults. A project that declares a lower limit sets it in its own config,
after the preset, at `error`, and keeps the old findings in ESLint's bulk-suppression file, which only shrinks.

| Limit | Key | In the preset |
|---|---|---|
| lines in a file (and in a component, with a `files` block) | `max-lines` | 1000 |
| lines in a function | `max-lines-per-function` | no entry |
| parameters | `max-params` | no entry (code.size.4 is proposed; its limit is 4) |
| cyclomatic complexity | `complexity` | no entry |
| nesting depth | `max-depth` | no entry |

`naming-convention` is not in the preset: its options are a list, which the generator cannot write yet.

## Cognitive complexity, where a project declares a limit

`code.size.3` counts functions with a cognitive complexity over 20. The preset has no entry for it and copies no
code from a plugin. A project that declares a cognitive limit adds `eslint-plugin-sonarjs`, unmodified, as a
development dependency:

```sh
pnpm add --save-dev --save-exact eslint-plugin-sonarjs@4.2.3
```

and these lines in its own `eslint.config.js`, with its own limit in place of 20 (`preset` is its import of
`eslint.config.js` from here):

```js
import sonarjs from "eslint-plugin-sonarjs";

export default [
  preset,
  { plugins: { sonarjs }, rules: { "sonarjs/cognitive-complexity": ["error", 20] } },
];
```

The plugin is LGPL-3.0-only, and so is `@sonarsource/analyzer-commons-configurations`, which it installs. Neither
is on the allowlist, so the project records these two exceptions where its own licence check reads them, each
with its end date:

```json
{
  "exceptions": [
    {
      "package": "eslint-plugin-sonarjs",
      "licence": "LGPL-3.0-only",
      "expires": "2027-06-22",
      "reason": "the cognitive-complexity lint rule, run unmodified as a development dependency"
    },
    {
      "package": "@sonarsource/analyzer-commons-configurations",
      "licence": "LGPL-3.0-only",
      "expires": "2027-06-22",
      "reason": "installed by eslint-plugin-sonarjs 4.2.3, run unmodified as a development dependency"
    }
  ]
}
```

A project that declares no limit installs neither package. A project that refuses LGPL leaves the limit
undeclared, and it then has no lint check of cognitive complexity: nothing else in the preset counts it, and the
other size keys do not stand in for it.
