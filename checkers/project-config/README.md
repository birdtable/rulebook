# project-config

One module, `check.mjs`, holding the checks of the manifest and compiler files: strictness, its reasons, test plugin pins, browser targets.

`check(input)` reads nothing but its input and returns `{findings, notJudged}`. An entry whose input is not there is in `notJudged`, with the reason.

| Entry | Holds when |
|---|---|
| `supply-age-5-pins` | a family's members are exact pins with one version each |
| `supply-age-5-together` | a change moves one family, and all of it |
| `supply-age-5-age` | the workspace file holds new releases back |
| `gates-command-15-once` | a task file declares each task once |
| `gates-command-15-tier` | every task is run by a task of the place `gate-tiers` |
| `gates-command-15-check` | a generate task has its check task |
| `gates-command-15-list` | no one line names every task but those of the place `gate-tiers` |
| `agents-instructions-1-size` | an instruction file is within the place `instruction-limit` (such as `12000 bytes`; there is no default) |
| `agents-instructions-1-check` | a numbered rule's check: `name` is a task or a tracked file |
| `agents-instructions-1-cited` | a rule number that code cites is in AGENTS.md |
| `postgres-client-3-budget` | the sum of concurrency times pool is under the limit (places `connection-limit`, `connection-users`) |
| `postgres-client-3-timeouts` | a test at `session-tests` reads both session timeouts back |
| `service-consumers-2` | the processing key outlives every way a message comes back (places `key-lifetime`, `return-times`) |
| `supply-install-11-version` | a manifest's oldest language version is one the project supports (`go-versions`, `node-versions`, `python-versions`) |
| `supply-licences-5` | each required shared module has a listed visibility, and a licence file in its installed copy (`made`: `shared-modules`) |
| `supply-bumps-5` | a shared package is not held to one 0.x minor by a caret |
| `supply-install-8-lock` | the lock file's direct list of each project is what its manifest declares |
| `supply-install-8-root` | in a workspace, no package imports a dependency of the root manifest |
| `supply-install-9-versions` | each dependency resolves to one version across the workspace |
| `supply-install-9-siblings` | a package of the workspace is depended on as `workspace:` |
| `ts-modules-3-type` | every package.json says `"type": "module"` |
| `web-parts-16-manifest` | no package.json outside the place `design-system` declares a UI kit (option `ui-kits`) |
| `ts-compiler-2` | no strictness flag that was on at the merge base is off |
| `ts-compiler-4` | a flag that is off has an `off:` comment, and a flag that is on has none |
| `ts-lint-config-9-exact` | each test lint plugin is written as one exact version |
| `ts-lint-config-9-peer` | the TypeScript version the lock file resolves is inside each test lint plugin's peer range there |
| `gates-own-rules-6-imports` | a script of the place `gate` imports nothing of the judged code outside `gate-exports` |
| `ts-type-safety-8-types` | a dependency the change adds has its own types or a types package in the lock; reads `installed`, plain copies [which CI makes](#the-installed-manifests) |
| `react-components-2-library` | no package.json declares a primitive library other than Base UI |
| `react-performance-2-splitting` | each call of the router's Vite plugin in a `vite.config.*` sets `autoCodeSplitting: true` |
| `tests-isolation-3-once` | `testcontainers` is imported in one place: one Go package, or one file of another language |
| `service-outbox-1` | a client of an event bus is imported in one folder |
| `web-parts-18` | with `.astro` or `.tsx` files tracked, a command runs `astro check` or the TypeScript compiler |
| `ts-lint-config-2-pruned` | no task file, script, manifest or workflow line passes `--pass-on-unpruned-suppressions` |
| `ts-lint-config-3-cache` | where an `eslint.config.*` turns typed linting on, no task file, script or workflow line runs `eslint --cache` |
| `ts-packages-1-exports` | a published package has an `exports` map with no wildcard subpath |
| `web-tokens-21-twice` | the manifest and `.browserslistrc` do not both write the browser targets |
| `web-tokens-21-none` | one of the two writes them |

The settings each entry reads, with their defaults, are `DEFAULTS` at the top of `check.mjs`. `test/pairs/<entry>/` holds the good and the bad project of each entry.

## The installed manifests

A made folder takes no link, and an install of npm or pnpm is full of them. So `installed` is a folder of plain copies,
which a step of CI makes after the install and before the checkers' run line. Name `.gragas/made/manifests/` as the place
`installed-manifests`, keep `.gragas/made/` out of git, and run:

```sh
for f in node_modules/*/package.json node_modules/@*/*/package.json node_modules/*/index.d.ts node_modules/@*/*/index.d.ts; do
	if [ -f "$f" ]; then
		to=.gragas/made/manifests/${f#node_modules/}
		mkdir -p "${to%/*}"
		cp "$f" "$to"
	fi
done
```

The places `shared-packages` (their names), `package-families` (one word a family: names joined by `:`, a name ending in `-` or `/` being a prefix), `module-visibility` (`name:public` or `name:private`), `connection-limit` (`file.json:/pointer`), `connection-users` (a word a service: its concurrency's pointer, `@`, its pool's) and `design-system` (the paths of the design system's own package.json) are the project's to fill. A place left unset takes the name its tool gives the file (`tsconfig*.json`, `package.json`, `pnpm-workspace.yaml`, `.browserslistrc`).
`ts-compiler-4` passes a project whose files write no flag as true or false: nothing there wants a reason.

## Misses

- A manifest with no `engines.node`, `go` line or `requires-python` passes where another states a version: no
  input says that it should state one.
