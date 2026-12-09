# eslint-plugin

The rulebook's ESLint rules, as one ESM package. Each rule holds one rule of the book, and its message names the
rule and what to write instead.

| Rule | Book rule | Reports |
|---|---|---|
| `rulebook/no-warn-severity` | ts.lint.3 | a rule or linter option set to warn in a flat config |
| `rulebook/module-boundary` | arch.layers.5 | an import that reaches into another module past its public entry |
| `rulebook/core-signature` | ts.type-safety.5 | `any`, `unknown` or an untyped record in an exported signature of a core file |
| `rulebook/thin-route` | react.routing.11 | a route file that fetches, renders markup, imports a second page or another group's module, or holds a long function |
| `rulebook/presentational-data` | react.components.1 | a presentational part that imports a data folder, fetches, or calls a query hook |

Use it in a flat config:

```js
import { plugin } from "eslint-plugin-rulebook/plugin";
import tsParser from "@typescript-eslint/parser";

export default [
  {
    plugins: { rulebook: plugin },
    rules: {
      "rulebook/no-warn-severity": "error",
      "rulebook/module-boundary": ["error", { root: "src/modules", aliases: ["@/modules"], entries: ["pages"] }],
      "rulebook/thin-route": ["error", { routes: "src/routes", aliases: ["@/modules"], maxLines: 10 }],
      "rulebook/presentational-data": ["error", { folder: "src/components", data: ["api", "store", "queries"] }],
    },
  },
  {
    files: ["**/core/**/*.ts"],
    languageOptions: { parser: tsParser, parserOptions: { projectService: true } },
    rules: { "rulebook/core-signature": ["error", { folder: "core" }] },
  },
];
```

`module-boundary` reads three options: `root`, the folder with one folder per module (`src/modules` when unset);
`aliases`, the import prefixes that name `root`; and `entries`, the file names besides `index` that a module
exposes.

`core-signature` reads types, so it needs typescript-eslint's parser with a project, and says so on every core file
when it has none. It reads `folder`, the folder name that makes a file core (`core` when unset), and checks what a
core file exports in place: the parameters and returns of functions and public methods, the types of values and
public properties, and exported interfaces and type aliases. It looks through unions, intersections, promises and
arrays. It does not follow `export { name }` lists or re-exports.

`thin-route` skips generated `*.gen.*` files and reads three options:

- `routes`, the routes folder (`src/routes` when unset)
- `aliases`, the import prefixes that name the modules folder (`@/modules` when unset)
- `maxLines`, the longest function a route file holds (10 when unset)

A route in a group folder, `(billing)`, imports only from the module of that name. Type-only imports bring no page
in.

`presentational-data` reads three options:

- `folder`, the presentational folder (`src/components` when unset)
- `data`, the names of data folders (`api`, `store` and `queries` when unset)
- `aliases`, the import prefixes that name the source root (`@` and `~` when unset)

A relative import is resolved, and one that stays inside `folder` is another part. A package import is never a data
folder. A `fetch` the file binds itself is not the global one.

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

Every dependency is one exact release with its row in `rulebook/lang/ts/libraries.yaml`, past the 7-day window,
and `test/register.test.ts` holds the two together.
