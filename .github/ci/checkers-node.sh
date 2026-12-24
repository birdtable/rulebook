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
# The licence-exception, coverage-floor, tsconfig-overlay and package-pins checkers have no dependency, so they run with nothing installed.
node --test checkers-held/licence-exceptions/test/check.test.mjs
node --test checkers-held/coverage-floor/test/check.test.mjs
node --test checkers-held/tsconfig-overlay/test/check.test.mjs
node --test checkers-held/package-pins/test/check.test.mjs
node --test checkers/release-presets/test/check.test.mjs
node --test checkers/name-lists/test/check.test.mjs
node --test checkers/name-lists/test/pairs.test.mjs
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
PATH="$tools:$PATH" node --test presets/gitleaks/test/scan.test.mjs
export npm_config_registry=https://registry.npmjs.org/
# The pnpm preset's test: it runs the pinned pnpm, offline, on the planted faults.
npm --prefix presets/pnpm ci --ignore-scripts --no-audit --no-fund
npm --prefix presets/pnpm test
cd checkers-held/eslint-plugin
npm ci --ignore-scripts --no-audit --no-fund
# The tsconfig checker's reading against the compiler's, with the typescript installed above.
node --test ../tsconfig-overlay/against-compiler/compiler.test.mjs
# The Vitest preset, run by the vitest installed above.
node --test ../../presets/vitest/test/preset.test.mjs
# Each tsc module mode's file, compiled by the typescript installed above.
node --test ../../presets/tsc/test/modes.test.mjs
npm run typecheck
npm run build
npm test
# The Astro preset's test: it builds a site with the preset and lints the planted faults.
cd ../../presets/astro
npm ci --ignore-scripts --no-audit --no-fund
npm test
# The web presets, each with its planted faults under its own pinned packages.
for preset in prettier size-limit eslint-suppressions; do
  cd "../$preset"
  npm ci --ignore-scripts --no-audit --no-fund
  npm test
done
