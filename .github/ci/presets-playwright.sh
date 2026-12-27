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
# The browser kit after it is not in that count: its cuts are 70 (60 and 10) and 130 (120 and 10), so with
# both apt tries cut the job can run out of time, and is then red.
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

mirrors=/etc/apt/apt-mirrors.txt
node=$(command -v node)
# system_packages <try> <seconds>: one try, as root so that the deadline reaches apt-get too.
system_packages() {
  local from start=$SECONDS status=0
  from=$(awk '/priority:1$/ { print $1 }' "$mirrors")
  echo "apt try $1: mirror $from, cut after $2 s"
  sudo timeout --kill-after=10 "$2" "$node" node_modules/@playwright/test/cli.js install-deps chromium webkit || status=$?
  echo "apt try $1: mirror $from, exit $status after $((SECONDS - start)) s"
  return "$status"
}
if ! system_packages 1 150; then
  # A try cut while dpkg was unpacking leaves packages half set up. dpkg can outlive the cut for a moment and
  # hold its lock: exit 2 then, and it is tried again for 9 s. Any other end goes on to the second try.
  start=$SECONDS
  while :; do
    status=0
    sudo timeout --kill-after=10 30 dpkg --configure -a || status=$?
    if [ "$status" != 2 ] || [ $((SECONDS - start)) -ge 9 ]; then break; fi
    sleep 1
  done
  echo "dpkg --configure -a: exit $status after $((SECONDS - start)) s"
  printf '%s\tpriority:%s\n' https://archive.ubuntu.com/ubuntu/ 1 https://security.ubuntu.com/ubuntu/ 2 |
    sudo tee "$mirrors" >/dev/null
  if ! system_packages 2 160; then
    echo "::error title=presets-playwright::the package mirrors did not deliver the browsers' system packages in either try, so the preset's test did not run"; exit 1
  fi
fi

start=$SECONDS
timeout --kill-after=10 60 npx --no-install playwright install chromium webkit
echo "browsers: $((SECONDS - start)) s"
npm test

# The browser kit: its Node tests, the good page against the bad one, and the recorded run on its made-up pages.
start=$SECONDS
node --test browser-kit/test/*.test.mjs
timeout --kill-after=10 60 npx --no-install playwright test browser-kit/test/pages.spec.mjs
# A recorded run on Actions needs a check run's number, which no extra check is given. These records are of
# made-up pages and thrown away, as their made-up commit is: 0 says no run.
GRAGAS_CHECK_RUN=0 timeout --kill-after=10 120 npx --no-install playwright test -c browser-kit/test/record/playwright.config.mjs
node browser-kit/test/record/told-apart.mjs
node browser-kit/test/record/more.mjs
echo "browser kit: $((SECONDS - start)) s"
