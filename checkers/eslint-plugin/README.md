# eslint-plugin

The rulebook's ESLint rules, as one ESM package. Each rule holds one rule of the book, and its message names the
rule and what to write instead.

| Rule | Book rule | Reports |
|---|---|---|
| `rulebook/no-warn-severity` | ts.lint.3 | a rule or linter option set to warn in a flat config |
| `rulebook/module-boundary` | arch.layers.5 | an import that reaches into another module past its public entry |
| `rulebook/one-network-module` | web.structure.1 | a browser network API used outside the one module allowed |
| `rulebook/cache-policy` | react.server-state.2 | a freshness time or a query key namespace written outside its file |
| `rulebook/story-states` | web.testing.8 | a story file without one of the named states |
| `rulebook/route-permissions` | web.permissions.9 | a navigation item that asks for another permission than its page |
| `rulebook/known-message-keys` | web.content.10 | a message key that no message file holds |
| `rulebook/owned-events` | service.events.3 | a publish of an event family the service does not own |
| `rulebook/registered-events` | service.outbox.6 | an outbox write of an event with no schema |
| `rulebook/runtime-globals` | ts.lint-config.6 | a plain script linted without the runtime's globals |
| `rulebook/inline-directive` | astro.lint.1 | `is:inline` in an `.astro` file that is not listed |
| `rulebook/compares-contract` | daemon.lifecycle.3 | a page client that never compares the contract number |
| `rulebook/parsed-signatures` | ts.type-safety.5 | an export whose signature names `any`, `unknown`, raw JSON or an untyped record |
| `rulebook/terminal-question` | cli.environment.3 | a question to the terminal outside the render code, one asked as a module loads or straight in `main`, and one with no limit on the wait |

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
and add to `files` any other file that holds a shared config. A severity held in a name, or `rules` that is itself a
name, a call or a spread, is not seen: the rule reads one file's text and cannot know the value, and shared rule sets
are common in a config. Nor can a rule, which sees one file at a time, know that a `named` pattern matches no file. It does not see an unset `reportUnusedDisableDirectives`, which ESLint reads as a warning in a flat config.

`module-boundary` reads three options: `root`, the folder with one folder per module (`src/modules` when unset);
`aliases`, the import prefixes that name `root`; and `entries`, the file names besides `index` that a module
exposes.
It does not see:

- A `root` that is not there: every file then passes. A rule here reads no disk.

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

`story-states` reads `states`, the export names a story file must have; it looks only at `*.stories.*` files, or those `named` (a pattern) matches. It does not check what a story shows. A file with a bare `export *` passes, as it may give any name. `route-permissions` compares only inside one object holding
`routes` and `nav`, and no permission worked out at run time. It gives the string `"a"` and the name `a` the same text, so the two count as equal. `cache-policy` does not see an assignment, such as `o.staleTime = 5000`.

`known-message-keys` reads `keys` and `calls` (`t` and `msg` when unset); `owned-events` reads `families` and `calls`
(`bus.publish`); `registered-events` reads `events`, `calls` (`outbox.write`) and `argument`, the place of the name
(1). With no list, every name written in such a call is reported. None of the three sees a name built at run time, nor a
write given as one object, nor a call written another way than `calls` lists it (`this.outbox.write`). A call with
nothing at `argument` is reported by `registered-events`.

`runtime-globals` looks at `.js`, `.mjs` and `.cjs` files (or `named`) and asks for `globals` (`process` when unset),
and for `window` under the folders in `browser`. Until `browser` is filled, a script may run in either, and `window` passes it too.
A global is one the config declares or a `/* global */` comment in the file names.
`compares-contract` reads `field` (`contract`) and `client`, the one client file; with no `client` it reports nothing, and neither when `client` names a file that is not there, as a rule here sees one file and reads no disk. That is the file that reads the number: the rule counts a comparison, a switch or a call that takes it. It does not see whether the comparison runs again after a reconnect. Any call that takes the field counts, so a file that only logs it passes.

`inline-directive` reads `exempt`, the globs of the `.astro` files where `is:inline` may stand; with none, every
use is reported. A glob is matched from the repository's root, the nearest folder above the file that holds `.git`,
so a project below the root writes `apps/site/src/layouts/Base.astro`, and a submodule counts from its own root.
Where no folder above holds `.git`, it is matched from the folder ESLint runs in. It asks for the config to read
`.astro` files with `astro-eslint-parser`. It does not see an `is:inline` in markup a script writes.

`parsed-signatures` takes `core`, the globs of the core modules' files, from the folder ESLint runs in; with no
`core`, every file the config gives the rule is judged. It needs type information
(`parserOptions.projectService`). Without types it fails the run. It reads each export's type: parameters, results,
properties and public members, through aliases and into the project's own types. It does not see:

- A type parameter or its constraint.
- The members of a type the language or a package declares. The language's type arguments are read, as in
  `Promise<unknown>`; a package's are not.
- A value inside a module that is not exported, and a `private`, `protected` or `#` member.

It reports a function that takes `unknown` even where it is the parser: a parser stands in the adapter.

`terminal-question` reads `rendering`, the files that draw the terminal's output, as globs from the working folder; with
none, every question is reported. It knows a question by the library function that asks it (`terminal-kit`,
`get-cursor-position` and `ansi-escapes`) and by its bytes, in a text, a template or a `const`. A limit is a
`setTimeout`, an `AbortSignal.timeout` or a `timeout` option, in the function that asks, in one of its file that it
calls, or in every caller of a function that only its file calls. Test files are not read. It does not see:

- A library that asks by itself when it is loaded.
- A question whose bytes are put together as the program runs, or whose text another file holds.
- Whether the limit guards this very read: a `setTimeout` that only sleeps counts as one.
- A render file that asks and then draws nothing.

The package has one subpath per unit (`./plugin` and one per rule) and no root entry. Importing any of them reads
nothing and starts nothing: the tests pack the package, install it into a scratch folder and import each subpath
with every read of a file, the network, the environment, a child process and a timer recorded. ESLint is a peer
dependency, `>=10.13.0 <11`.

What these tests do not see: the recorder watches the file system, child processes, `net`, `tls`, `http`,
`https`, `dgram`, the timers, `fetch` and the environment; it does not wrap other modules, such as `dns`, `http2`,
worker threads or a native addon. `dist` is held by the shape of its imports alone: each rule's behaviour is
tested from `src`.

Build and test it on the node `tools.yaml` pins:

```sh
npm ci --ignore-scripts
npm run typecheck
npm run build
npm test
```

The tests run on Linux and macOS only as written: `test/package.test.ts` starts `npm` by name with no shell, which on
Windows does not find `npm.cmd`.

Every dependency is one exact release with its row in `test/releases.json`, past the 7-day window,
and `test/register.test.ts` holds the two together.
