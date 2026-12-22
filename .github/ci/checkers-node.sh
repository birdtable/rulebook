#!/usr/bin/env bash
# The TypeScript checkers, on the node tools.yaml pins (the content workflow installs it from the same file):
# typechecked, built and tested. npm ci installs the lockfile's packages by their sha512 integrity with no
# install script run, and each package's own tests hold its installs to rulebook/lang/ts/libraries.yaml
# (supply.intake.6, supply.age.1) before its rules are tested. Run from the repository's root by ci.yml.
set -eo pipefail
. .github/ci/pins.sh
want=$(pin node)
if [ "$(node --version)" != "v$want" ]; then
  echo "::error file=tools.yaml::node is $(node --version), not the pinned v$want"; exit 1
fi
# The licence-exception, coverage-floor and tsconfig-overlay checkers have no dependency, so they run with nothing installed.
node --test rulebook/checkers/licence-exceptions/test/check.test.mjs
node --test rulebook/checkers/coverage-floor/test/check.test.mjs
node --test rulebook/checkers/tsconfig-overlay/test/check.test.mjs
cd rulebook/checkers/eslint-plugin
export npm_config_registry=https://registry.npmjs.org/
npm ci --ignore-scripts --no-audit --no-fund
# The tsconfig checker's reading against the compiler's, with the typescript installed above.
node --test ../tsconfig-overlay/against-compiler/compiler.test.mjs
npm run typecheck
npm run build
npm test
# The Astro preset's test: it builds a site with the preset and lints the planted faults.
cd ../../../presets/astro
npm ci --ignore-scripts --no-audit --no-fund
npm test
