# shellcheck shell=bash
# The browsers of the pinned release and their system packages, for the Playwright jobs' scripts to source:
# from held/playwright, after npm ci, on a hosted runner. The head of each script counts the time of these cuts.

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
    echo "::error title=playwright-browsers::the package mirrors did not deliver the browsers' system packages in either try, so this job's tests did not run"; exit 1
  fi
fi

start=$SECONDS
timeout --kill-after=10 60 npx --no-install playwright install chromium webkit
echo "browsers: $((SECONDS - start)) s"
