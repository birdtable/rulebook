#!/usr/bin/env bash
# The Playwright preset's test, in a job of its own: it installs the browsers of the pinned release and their
# system packages, which only a change to the preset needs. Run from the repository's root by ci.yml.
set -eo pipefail
. .github/ci/pins.sh
want=$(pin node)
if [ "$(node --version)" != "v$want" ]; then
  echo "::error file=tools.yaml::node is $(node --version), not the pinned v$want"; exit 1
fi
export npm_config_registry=https://registry.npmjs.org/
cd presets/playwright
npm ci --ignore-scripts --no-audit --no-fund
npx --no-install playwright install --with-deps chromium webkit
npm test
