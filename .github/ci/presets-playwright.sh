#!/usr/bin/env bash
# The Playwright preset's test, in a job of its own: it installs the browsers of the pinned release and their
# system packages, which only a change to the preset needs. Run from the repository's root by ci.yml.
#
# A slow package mirror can trickle for longer than the job may run, so the system packages get two tries, each
# cut at a deadline, and the second goes to Ubuntu's main mirror over https. apt checks Ubuntu's signatures
# whichever mirror serves. What was fetched by a cut try stays in apt's cache for the next one.
#
# The job has 600 s. The worst case here is 545 s: 30 before this script, 5 for npm, 160 for the first try
# (150 and 10 to kill it), 10 to wait for dpkg's lock, 40 to mend it (30 and 10), 170 for the second try
# (160 and 10), 70 for the browsers (60 and 10) and 60 for the test.
set -eo pipefail
. .github/ci/pins.sh
want=$(pin node)
if [ "$(node --version)" != "v$want" ]; then
  echo "::error file=tools.yaml::node is $(node --version), not the pinned v$want"; exit 1
fi
# The system packages are installed as root and the runner's mirror file is rewritten: a hosted runner's to
# change, and nobody else's machine.
if [ "${RUNNER_ENVIRONMENT:-}" != github-hosted ]; then
  echo "::error title=presets-playwright::this script changes the system, so it runs on a GitHub-hosted runner alone"; exit 1
fi
export npm_config_registry=https://registry.npmjs.org/
cd held/playwright
npm ci --ignore-scripts --no-audit --no-fund

. ../../.github/ci/playwright-browsers.sh
npm test
