#!/usr/bin/env bash
# The TypeScript checkers, on the node tools.yaml pins (the content workflow installs it from the same file):
# typechecked, built and tested. npm ci installs the lockfile's packages by their sha512 integrity with no
# install script run, and each package's own tests hold its installs to its test/releases.json
# (supply.intake.6, supply.age.1) before its rules are tested. Run from the repository's root by ci.yml.
set -eo pipefail
. .github/ci/pins.sh
want=$(pin node)
if [ "$(node --version)" != "v$want" ]; then
  echo "::error file=tools.yaml::node is $(node --version), not the pinned v$want"; exit 1
fi
# The release's build of the checkers, on planted trees it must build and refuse.
bash .github/ci/checkers-build-test.sh
# The checkers below have no dependency, so they run with nothing installed.
node --test checkers/licence-exceptions/test/check.test.mjs
node --test checkers/coverage-floor/test/check.test.mjs
node --test checkers/tsconfig-overlay/test/check.test.mjs
node --test checkers/package-pins/test/check.test.mjs
node --test .github/ci/release-presets/test/check.test.mjs
node --test checkers/name-lists/test/check.test.mjs
node --test checkers/name-lists/test/pairs.test.mjs
node --test checkers/layers/test/check.test.mjs
node --test checkers/layers/test/composition.test.mjs
node --test checkers/layers/test/domains.test.mjs
node --test checkers/layers/test/enforced.test.mjs
node --test checkers/layers/test/exactly-one.test.mjs
node --test checkers/layers/test/family.test.mjs
node --test checkers/layers/test/imported.test.mjs
node --test checkers/layers/test/new-ways.test.mjs
node --test checkers/layers/test/report.test.mjs
node --test checkers/layers/test/widened.test.mjs
node --test checkers/change-records/test/check.test.mjs
node --test checkers/dependency-records/test/check.test.mjs
node --test checkers/measure-records/test/check.test.mjs
node --test checkers/project-config/test/check.test.mjs
node --test checkers/stylesheets/test/check.test.mjs
node --test checkers/design-values/test/check.test.mjs
node --test checkers/built-web/test/check.test.mjs
node --test checkers/infra-plan/test/check.test.mjs
node --test checkers/web-source/test/check.test.mjs
node --test checkers/lint-reports/test/check.test.mjs
# What every checker's folder imports, held over all of them at once.
node --test checkers/imports.test.mjs
node --test checkers/moved-places.test.mjs
# The program that runs the check(input) checkers, on made-up releases and projects.
node --test checkers/rulebook-checks/test/run.test.mjs
# What a config and the pin's skips say of a finding, by the rows gragas holds its own code to.
node --test checkers/rulebook-checks/test/rules.test.mjs
# Which entries it can judge from a project's files alone, held to each entry's own good and bad project.
node --test checkers/rulebook-checks/test/files-alone.test.mjs
# What the run of the rulebook's pairs calls red, on planted folders.
node --test checkers/rulebook-checks/test/pairs-run.test.mjs
node --test checkers/input.test.mjs
node --test checkers/listed.test.mjs
node --test checkers/bans.test.mjs
node --test checkers/gate-records/test/check.test.mjs
node --test checkers/baselines/test/check.test.mjs
node --test checkers/web-budget/test/check.test.mjs
node --test checkers/docs/test/check.test.mjs
node --test checkers/command-tree/test/check.test.mjs
node --test checkers/contracts/test/check.test.mjs
node --test checkers/env-files/test/check.test.mjs
node --test checkers/copied-files/test/check.test.mjs
node --test checkers/fuzz-targets/test/check.test.mjs
node --test checkers/structure/test/check.test.mjs
node --test checkers/sql-files/test/check.test.mjs
node --test checkers/unit-files/test/check.test.mjs
node --test checkers/gate-steps/test/check.test.mjs
node --test checkers/gate-steps/test/own-scripts-gated.test.mjs
node --test checkers/gate-steps/test/runner-flags.test.mjs
# The gitleaks preset is tested by gitleaks itself: the release archive content.yml scans with, refused
# unless its sha256 is the pin.
gitleaks_version=8.30.1
gitleaks_sha256=551f6fc83ea457d62a0d98237cbad105af8d557003051f41f3e7ca7b3f2470eb
tools=$(mktemp -d)
curl -fsSL --retry 3 -o "$tools/gitleaks.tar.gz" \
  "https://github.com/gitleaks/gitleaks/releases/download/v$gitleaks_version/gitleaks_${gitleaks_version}_linux_x64.tar.gz"
got=$(sha256sum "$tools/gitleaks.tar.gz" | awk '{print $1}')
if [ "$got" != "$gitleaks_sha256" ]; then
  echo "::error title=gitleaks::the archive is sha256 $got, not the pinned $gitleaks_sha256"; exit 1
fi
tar -xzf "$tools/gitleaks.tar.gz" -C "$tools" gitleaks
PATH="$tools:$PATH" node --test held/gitleaks/test/scan.test.mjs
export npm_config_registry=https://registry.npmjs.org/
# The pnpm preset's test: it runs the pinned pnpm, offline, on the planted faults.
npm --prefix held/pnpm ci --ignore-scripts --no-audit --no-fund
npm --prefix held/pnpm test
cd checkers/eslint-plugin
npm ci --ignore-scripts --no-audit --no-fund
# The tsconfig checker's reading against the compiler's, with the typescript installed above.
node --test ../tsconfig-overlay/against-compiler/compiler.test.mjs
# The Vitest preset, run by the vitest installed above.
node --test ../../held/vitest/test/preset.test.mjs
npm run typecheck
npm run build
npm test
# The Astro preset's test: it builds a site with the preset and lints the planted faults.
cd ../../held/astro
npm ci --ignore-scripts --no-audit --no-fund
npm test
# The web presets, each with its planted faults under its own pinned packages.
for preset in prettier size-limit eslint-suppressions; do
  cd "../$preset"
  npm ci --ignore-scripts --no-audit --no-fund
  npm test
done
