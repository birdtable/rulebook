# eslint-plugin

The rulebook's ESLint rules, as one ESM package. Each rule holds one rule of the book, and its message names the
rule and what to write instead.

| Rule | Book rule | Reports |
|---|---|---|
| `rulebook/no-warn-severity` | ts.lint.3 | a rule or linter option set to warn in a flat config |
| `rulebook/module-boundary` | arch.layers.5 | an import that reaches into another module past its public entry |
| `rulebook/one-network-module` | web.structure.1 | a browser network API used outside the one module allowed |
| `rulebook/cache-policy` | react.server-state.2 | a freshness time or a query key namespace written outside its file |

Use it in a flat config:

```js
import { plugin } from "eslint-plugin-rulebook/plugin";

export default [
  { plugins: { rulebook: plugin } },
  {
    files: ["**/eslint.config.{js,mjs,cjs,ts,mts,cts}"],
    rules: { "rulebook/no-warn-severity": "error" },
  },
  {
    rules: {
      "rulebook/module-boundary": ["error", { root: "src/modules", aliases: ["@/modules"], entries: ["pages"] }],
    },
  },
];
```

`no-warn-severity` reads every property named `rules`, whatever object holds it, so turn it on for config files alone,
and add to `files` any other file that holds a shared config.

`module-boundary` reads three options: `root`, the folder with one folder per module (`src/modules` when unset);
`aliases`, the import prefixes that name `root`; and `entries`, the file names besides `index` that a module
exposes.
It does not see:

- `import()` of a template, `require()` or `import x = require()`.
- An alias import when `aliases` is unset.
- A layout other than `src/modules` when `root` is unset.

`one-network-module` reads `allow`, the files and folders that may reach the network; with none, every use is
reported. It does not follow a connector object's `get` or `post`, a host held under another name (`const w = window`)
or a name in a template bracket, and does not look at code that writes a URL.
It also does not see:

- `globalThis.window.fetch`.
- A destructured parameter default.
- `sendBeacon` in a nested pattern.
- Node's own network modules, or client packages.

It still reports a network name after `implements` or in an interface's `extends`, which reaches nothing.

`cache-policy` reads `policy`, the files that may write `staleTime` or `gcTime`, and `keys`, the files that may
write a query key's first segment. It sees a key only as a `queryKey` property, not as an argument of a call such as
`setQueryData`, and a time only when the value is a number or arithmetic over numbers. It does not see:

- Arithmetic with a name in it, such as `5 * MINUTE`.
- A time written as `"static"`, a conditional or a function.
- A first segment made by concatenation, or one that is a number or an object.
- A key array held in a `const` and passed by name.
- Two key files claiming one namespace.

The package has one subpath per unit (`./plugin` and one per rule) and no root entry. Importing any of them reads
nothing and starts nothing: the tests pack the package, install it into a scratch folder and import each subpath
with every read of a file, the network, the environment, a child process and a timer recorded. ESLint is a peer
dependency, `>=10.13.0 <11`.

Build and test it on the node `tools.yaml` pins:

```sh
npm ci --ignore-scripts
npm run typecheck
npm run build
npm test
```

Every dependency is one exact release with its row in `docs/registers/ts/libraries.yaml`, past the 7-day window,
and `test/register.test.ts` holds the two together.
