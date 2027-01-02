# ESLint preset

<!-- ahead-of-release -->
> This page is ahead of the last release: it describes the next one, which needs gragas 0.13.0, and neither is
> released yet. To set up release 7.0.0, follow
> [the page as it was for that release](https://github.com/birdtable/rulebook/blob/e1e8394fb42b0db7479528e7c52c939b003b1f4e/docs/tools/eslint.md).

<!-- /ahead-of-release -->
This release needs gragas 0.13.0 or later.

On Windows, gragas doesn't read the configs of ESLint, tsc and markdownlint-cli2, because it can't cut a
program off from the network there; `gragas check` lists them as not checked.

The preset is generated from the rulebook. It imports the plugins its rules name, registers them and sets the
TypeScript parser, so a project registers none of them again. In a project gragas builds it at
`.gragas/presets/eslint/eslint.config.mjs`, and the project's `eslint.config.js` imports that file.

## Install

gragas builds the preset into the project, and the preset brings no plugin, so one command installs ESLint and
every plugin the preset imports, each at an exact version. The versions are those of the line the ESLint plugin of
gragas prints at `gragas init`; `globals` is for the config below. The project's `package.json` says
`"type": "module"`.

With pnpm:

```sh
pnpm add --save-dev --save-exact eslint@10.16.0 @eslint/js@10.0.1 typescript-eslint@8.74.0 typescript@6.0.3 \
  @eslint-community/eslint-plugin-eslint-comments@4.8.1 @tanstack/eslint-plugin-query@5.108.6 \
  eslint-plugin-import-x@4.19.0 eslint-plugin-jsx-a11y-x@0.2.1 \
  eslint-plugin-better-tailwindcss@4.12.0 eslint-plugin-react@7.37.5 \
  @eslint-react/eslint-plugin@5.28.8 eslint-plugin-react-hooks@7.1.1 \
  eslint-plugin-react-you-might-not-need-an-effect@1.4.0 eslint-plugin-zod@5.4.0 @vitest/eslint-plugin@1.6.28 \
  eslint-plugin-check-file@3.3.2 eslint-plugin-i18next@6.1.5 eslint-plugin-react-refresh@0.5.8 \
  eslint-plugin-storybook@11.0.6 @typescript-eslint/scope-manager@8.74.0 @typescript-eslint/utils@8.74.0 \
  astro-eslint-parser@1.4.0 globals@17.15.0
```

With npm:

```sh
npm install --save-dev --save-exact --legacy-peer-deps \
  eslint@10.16.0 @eslint/js@10.0.1 typescript-eslint@8.74.0 typescript@6.0.3 \
  @eslint-community/eslint-plugin-eslint-comments@4.8.1 @tanstack/eslint-plugin-query@5.108.6 \
  eslint-plugin-import-x@4.19.0 eslint-plugin-jsx-a11y-x@0.2.1 \
  eslint-plugin-better-tailwindcss@4.12.0 eslint-plugin-react@7.37.5 \
  @eslint-react/eslint-plugin@5.28.8 eslint-plugin-react-hooks@7.1.1 \
  eslint-plugin-react-you-might-not-need-an-effect@1.4.0 eslint-plugin-zod@5.4.0 @vitest/eslint-plugin@1.6.28 \
  eslint-plugin-check-file@3.3.2 eslint-plugin-i18next@6.1.5 eslint-plugin-react-refresh@0.5.8 \
  eslint-plugin-storybook@11.0.6 @typescript-eslint/scope-manager@8.74.0 @typescript-eslint/utils@8.74.0 \
  astro-eslint-parser@1.4.0 globals@17.15.0
```

npm needs `--legacy-peer-deps` because `eslint-plugin-react` 7.37.5 declares ESLint 9.7 as the newest it works
with; without the flag npm stops with `ERESOLVE`. pnpm warns and goes on.

A plain `npm ci` stops the same way after an install with the flag. So a project that runs `npm ci` adds this to
its `package.json` before it installs, and then installs without `--legacy-peer-deps`:

```json
{
  "overrides": { "eslint-plugin-react": { "eslint": "$eslint" } }
}
```

With `hoist: false` or the global virtual store, the preset does not load: use pnpm's default layout.

None of these packages needs its install script for the preset, so you can add `--ignore-scripts`.

A project that follows the part `arch` and names the places `layers.core` and `layers.domain` installs one package
more, since its preset then imports it, and `gragas preset --apply` says so. With pnpm:

```sh
pnpm add --save-dev --save-exact eslint-import-resolver-typescript@4.4.6
```

With npm:

```sh
npm install --save-dev --save-exact --legacy-peer-deps eslint-import-resolver-typescript@4.4.6
```

The React plugins are installed in a project without React as well. `@vitest/eslint-plugin` needs Node 22 or
later.

## The release itself

The preset loads the rulebook's own checker from the release, so the project installs the release too, by the commit
its tag names, and `gragas init` is told with `--installed` to take the release from that package. This shows the
commit of the release that `--version` names:

```sh
git ls-remote https://github.com/birdtable/rulebook 'refs/tags/v7.0.0^{}'
```

With pnpm:

```sh
pnpm add --save-dev --save-exact gragas-rules@git+https://github.com/birdtable/rulebook.git#<commit>
```

With npm:

```sh
npm install --save-dev --save-exact --legacy-peer-deps gragas-rules@git+https://github.com/birdtable/rulebook.git#<commit>
```

`gragas upgrade` takes the version of the installed package, so to move to a newer release install its commit first
and then run `gragas upgrade`.

The rulebook's own checker, which a step of the project's CI runs ([rulebook-checks](../../checkers/rulebook-checks/README.md)),
is read from this package too. So a project of another language installs it with its package manager as well: a Go
project too, which then has a `package.json` for it.

## Check the install with gragas

In your project, with the packages installed, keep `node_modules/` in `.gitignore` and run these, with your own
parts and kinds.

```sh
git init
gragas init --kind project --rulebook gragas-rules --from https://github.com/birdtable/rulebook --version 7.0.0 \
  --tags part:ts,kind:cli --installed gragas-rules
```

The release's plugins are not approved on this machine yet, so gragas writes nothing: the plan names them and prints
the line that shows what they may do, with the release's hash. Run it:

```sh
gragas plugin approve --from https://github.com/birdtable/rulebook --version 7.0.0 \
  --content-hash t2:<hash>
```

The project's plugins are the ones the release ships, so none is added. Approving is your own decision: it lets
gragas run the plugins' code on your machine, with the grants they list. The line above records nothing. It shows
every plugin of the release, with its grants and its digest, and ends on the line to type. One approval covers all
of them, and the digest in that line is one over all of them.

A release ships two files of each plugin, its `plugin.json` and `plugin.wasm`, and these digests are over those two,
so they are not the ones in the `RELEASES` file of gragas-plugins. What you decide on is the grants shown and the
release you pinned. The release also ships checks, which are code by the publisher `birdtable`: `init` writes nothing
until `--publisher birdtable` says yes to them. Read the grants, type the line, then set the project up:

```sh
gragas plugin approve --from https://github.com/birdtable/rulebook --version 7.0.0 \
  --content-hash t2:<hash> --digest sha256:<digest> --apply
gragas init --kind project --rulebook gragas-rules --from https://github.com/birdtable/rulebook --version 7.0.0 \
  --tags part:ts,kind:cli --installed gragas-rules --publisher birdtable --apply
gragas fetch --apply
```

In CI, and on another machine, the lock's plugins are approved by one digest. This shows them and ends on the line:

```sh
gragas fetch --apply
gragas plugin approve --from-lock
```

Read the grants, and put the line in the workflow with the digest typed in it:

```sh
gragas plugin approve --from-lock --digest sha256:<digest> --apply
```

`gragas check` judges the files git tracks, so commit before you run it. In a project
that has files already, look at `git status` first: `git add -A` takes every file that is not ignored.

```sh
git add -A
git commit -m gragas
gragas check
```

With these steps alone, `gragas check` ends 4, not ready: it names `eslint`, `tsc`, `ast-grep`,
`dependency-cruiser` and `rulebook-checks` as not judged. gragas starts no program below the project, so the ESLint
in `node_modules` is for your own runs. For gragas to judge the first four, install them outside the project and
name them in your tools file or under `tool-paths` in your gragas settings file, and in that settings file turn
gragas's network block on with `sandbox: netblock` (the default is `none`). `rulebook-checks`, which the release
ships, also runs only behind that block. Both files are your own, not the project's. The plugins stay installed in
the project. gragas's
[A node tool, with ESLint as the example](https://github.com/birdtable/gragas/blob/main/docs/settings.md#a-node-tool-with-eslint-as-the-example)
has the steps.

The rules placed for `ast-grep`, `tsc` and `dependency-cruiser` are in force only once the project's `sgconfig.yml`,
`tsconfig.json` and `.dependency-cruiser.json` load them: add the lines that `gragas init` prints for these three
files, which it does not write.

## The recommended sets

`ts.lint.5` has the config extend `@eslint/js` 10.0.1 recommended and typescript-eslint 8.66.0
`strictTypeChecked` (the versions the rule was reviewed at; install the ones above), every rule an error except `@typescript-eslint/require-await`, which is off. The rule is on
trial, so the preset holds its entries as warnings until a release promotes it.

## The whole eslint.config.js

The preset holds rule entries, the plugins and the parser. A project's own config adds the lines that hold
`ts.lint-config.5` to `.8`: tests are linted without type information and without the function-length cap, plain
scripts get the runtime's globals, root config files parse, and generated folders are not linted.

```js
import js from "@eslint/js";
import rulebook from "./.gragas/presets/eslint/eslint.config.mjs";
import globals from "globals";
import tseslint from "typescript-eslint";

const tests = ["**/*.test.{ts,tsx}"];
const scripts = ["**/*.{js,mjs,cjs}"];

export default [
  { ignores: ["**/dist/**", "**/coverage/**", "**/.cache/**", "**/.sst/**", "**/cdk.out/**", "**/*.gen.ts"] },
  ...rulebook,
  {
    files: ["**/*.{ts,tsx,mts,cts}"],
    languageOptions: {
      parserOptions: { projectService: { allowDefaultProject: ["*.config.ts"] }, tsconfigRootDir: import.meta.dirname },
    },
  },
  { files: tests, ...tseslint.configs.disableTypeChecked },
  { files: scripts, ...tseslint.configs.disableTypeChecked },
  { files: scripts, languageOptions: { globals: globals.node }, rules: js.configs.recommended.rules },
];
```

The preset is a list, so it is spread into the config. Give it by this import: a path as a string under
`extends` does not load it.

`allowDefaultProject` takes the root config files the compiler's `include` leaves out. Add the project's own
build, coverage, infrastructure and generated paths to `ignores`.

In a React project, two rules of other plugins need type information, which tests are linted without.
`@tanstack/query/no-void-query-fn` finds nothing in a test file, because it has no types there.
`@eslint-react/no-leaked-conditional-rendering` (`react.lint.7`) is exempt in `*.test.*` and `*.spec.*` files: the
preset does not run it there, and `gragas check` lists the exemption. A `*.spec.tsx` file loses the check too, although
the config above lints it with types. The rule is new and on trial in 4.0.0, so the check is a warning until a release
promotes it.

ESLint isn't run on a folder you ignore. `gragas check` counts such a folder, once for each bound rule, and goes on
where git tracks no source file in it, as in a generated folder or a folder of Markdown alone. It fails and names the
folder where git tracks a `.js`, `.mjs`, `.cjs`, `.ts`, `.mts`, `.cts`, `.jsx` or `.tsx` file in it. It has four
limits:

- The plugin takes a folder named `node_modules`, `dist`, `build`, `out`, `coverage`, `.next`, `.nuxt`, `.output`,
  `.svelte-kit`, `.turbo`, `.cache`, `.vercel` or `storybook-static` as made by a tool: ignored, it is neither counted
  nor failed, also where git tracks sources in it.
- `gen/**` ignored at the root also counts the sources in a deeper `packages/a/gen`.
- A pattern the plugin can't follow (`{src,lib}/**`, `packages/*/src/**`, a list that is imported) gives no finding,
  so write folders out one by one.
- An exemption is by rule, so one written for an ignored folder also covers a folder ignored later.

The plugin's README names two rarer ones.

## Lists and exemptions a project writes

These depend on the project's own module names and paths, or on a setting the generator cannot write yet, so a
project adds them after `preset`. ESLint replaces a rule's setting where a later object sets the rule again and
does not merge the two. The preset sets `no-restricted-imports` and `no-restricted-syntax` in several objects, one
for each set of files, so no one object holds the whole list. A project's own ban is added to each of those objects,
in its place: each keeps its files and its own list. The names below are examples; put the project's own.

```js
import preset from "./.gragas/presets/eslint/eslint.config.mjs";

// adds to the setting of one rule in every object of the preset that sets it
const extend = (config, name, add) =>
  config.map((entry) => {
    const setting = entry.rules?.[name];
    if (!Array.isArray(setting)) return entry;
    return { ...entry, rules: { ...entry.rules, [name]: add(setting) } };
  });

const imports = extend(preset, "no-restricted-imports", ([severity, held]) => [
  severity,
  { ...held, patterns: [...(held?.patterns ?? []), { group: ["../../*"], message: "import a module through its public entry." }] },
]);
const rulebook = extend(imports, "no-restricted-syntax", (setting) => [
  ...setting,
  { selector: "LabeledStatement", message: "no labels here." },
]);

export default [
  ...rulebook,
  { linterOptions: { reportUnusedDisableDirectives: "error" } },
  // the one folder that may read the environment (service.config.1)
  { files: ["src/config/**"], rules: { "no-restricted-properties": "off" } },
];
```

The project's ban holds on the files where the preset sets the rule. ESLint gives no message when a setting is
replaced: a later object that sets one of these two rules afresh stops the preset's bans of it being reported.

The book binds its import bans one named entry at a time (`no-restricted-imports:<name>`), and the ESLint
plugin merges them into the rule's one setting. The module that owns a job (the shared client, the identity owner) takes
a waiver on the import line, `// eslint-disable-next-line no-restricted-imports -- <waiver id>: <reason>`, never on
a folder or in the config. It switches off every named ban on that line, but only for that one import.

Old findings go in ESLint's bulk-suppression file (`eslint --suppress-all`), which keeps a count per file and
rule and fails the run on an entry that was not pruned (`ts.lint-config.1`).

A `@ts-expect-error` opens its description with a ticket, `: #123 the reason`. The preset holds that pattern; a
project with another ticket form sets `@typescript-eslint/ban-ts-comment` again after `preset`, with its own pattern and the other options repeated.

Commented-out code (`code.comments.3`) is found by `eslint-plugin-sonarjs`, under the same licence terms as the
cognitive limit below: `"sonarjs/no-commented-code": "error"`.

## Lower limits a project declares

The preset holds the book's own defaults. A project that declares a lower limit sets it in its own config,
after the preset, at `error`, and keeps the old findings in ESLint's bulk-suppression file, which only shrinks.

| Limit | Key | In the preset |
|---|---|---|
| lines in a file (and in a component, with a `files` block) | `max-lines` | 1000 |
| lines in a function | `max-lines-per-function` | 50, as a warning (code.size.2) |
| parameters | `max-params` | 4 (code.size.4) |
| cyclomatic complexity | `complexity` | ESLint's default of 20, as a warning (code.size.3) |
| nesting depth | `max-depth` | ESLint's default of 4, as a warning (code.size.3) |

`naming-convention` is not in the preset: its options are a list, which the generator cannot write yet.

## Cognitive complexity, where a project declares a limit

`code.size.3` counts functions with a cognitive complexity over 20. The preset has no entry for it and copies no
code from a plugin. A project that declares a cognitive limit adds `eslint-plugin-sonarjs`, unmodified, as a
development dependency:

```sh
pnpm add --save-dev --save-exact eslint-plugin-sonarjs@4.2.3
```

and these lines in its own `eslint.config.js`, with its own limit in place of 20 (`preset` is its import of
the preset):

```js
import sonarjs from "eslint-plugin-sonarjs";

export default [
  ...preset,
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
