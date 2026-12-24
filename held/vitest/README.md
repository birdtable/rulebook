# Vitest preset

One shared config for every project (`ts.runtime.3`, `tests.runners.3`), Vitest 5.

```js
// vitest.config.mjs
import { defineConfig, mergeConfig } from "vitest/config";
import shared from "<where the preset is>/shared.mjs";

export default mergeConfig(shared, defineConfig({ test: { include: ["src/**/*.test.ts"] } }));
```

- `globals: false`: a test imports `test` and `expect`.
- `passWithNoTests: false`: a run that finds no test fails (`tests.selection.8`, `gates.measures.6`). The flag
  `--passWithNoTests` on a command line overrides it, so no script passes it.
- Coverage uses the `v8` provider and writes `json-summary`, which the per-file floor reads
  (`tests.measures.5`). The project installs `@vitest/coverage-v8` and turns coverage on for its slowest tier.

The globs, projects and environments are the project's. The preset sets no `include`, neither for tests nor for
coverage. With no `coverage.include`, Vitest counts only the files a test loads: a source file that no test loads
is not in the report, and the per-file floor does not see it. A project names its sources in `coverage.include`.
