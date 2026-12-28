#!/usr/bin/env bash
# The browser kit's tests, in a job of their own: its Node tests, the good page against the bad one, and the
# recorded run on its made-up pages. Run from the repository's root by ci.yml.
#
# The job has 600 s. The worst case here is 595 s: 30 before this script, 5 for npm, 450 for the system
# packages and the browsers (playwright-browsers.sh: 160, 10, 40, 170 and 70, as in presets-playwright.sh),
# 15 for the Node tests (10 and 5 to kill them), 25 for the two pages (20 and 5) and 70 for the recorded
# run (65 and 5).
set -eo pipefail
. .github/ci/pins.sh
want=$(pin node)
if [ "$(node --version)" != "v$want" ]; then
  echo "::error file=tools.yaml::node is $(node --version), not the pinned v$want"; exit 1
fi
# The system packages are installed as root and the runner's mirror file is rewritten: a hosted runner's to
# change, and nobody else's machine.
if [ "${RUNNER_ENVIRONMENT:-}" != github-hosted ]; then
  echo "::error title=presets-browser-kit::this script changes the system, so it runs on a GitHub-hosted runner alone"; exit 1
fi
export npm_config_registry=https://registry.npmjs.org/
cd held/playwright
npm ci --ignore-scripts --no-audit --no-fund
. ../../.github/ci/playwright-browsers.sh

start=$SECONDS
timeout --kill-after=5 10 node --test browser-kit/test/*.test.mjs
echo "node tests: $((SECONDS - start)) s"
start=$SECONDS
timeout --kill-after=5 20 npx --no-install playwright test browser-kit/test/pages.spec.mjs
echo "the two pages: $((SECONDS - start)) s"
start=$SECONDS
# A recorded run on Actions needs a check run's number, which no extra check is given. These records are of
# made-up pages and thrown away, as their made-up commit is: 0 says no run.
GRAGAS_CHECK_RUN=0 timeout --kill-after=5 65 npx --no-install playwright test -c browser-kit/test/record/playwright.config.mjs
echo "the recorded run: $((SECONDS - start)) s"
node browser-kit/test/record/told-apart.mjs
node browser-kit/test/record/more.mjs
