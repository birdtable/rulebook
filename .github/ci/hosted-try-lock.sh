#!/usr/bin/env bash
# For one trial run alone, never landed: writes the plugin lock of the pins in tools.yaml on this runner with
# lock-plugins.sh, gives the cspell line the digest that lock holds, and commits both on this runner alone, so that
# the job runs the mended plugin before a lock of it is committed. prepare.sh then holds every plugin's line to
# the lock. No other line takes a digest from this run.
# usage: bash .github/ci/hosted-try-lock.sh, from the repository's root, before .github/ci/prepare.sh
set -euo pipefail
[ "${GITHUB_ACTIONS:-}" = true ] || { echo 'This writes plugins/ and runs on a hosted runner alone.' >&2; exit 1; }

bash .github/ci/lock-plugins.sh
digest=$(jq -er '.plugins[] | select(.name == "cspell" and .version == "4.0.0") | .digest' plugins/lock.json)
source=$(sed -n -E 's#^gragas-plugins: \{commit: ([0-9a-f]{40})\}$#\1#p' tools.yaml)
sed -i -E "s#^(  cspell@4\.0\.0: \{.*commit: )[0-9a-f]{40}, digest: \"sha256:[0-9a-f]{64}\"\}\$#\1$source, digest: \"$digest\"}#" tools.yaml
grep -q -F -- "commit: $source, digest: \"$digest\"}" tools.yaml
git add tools.yaml
git -c user.name='github-actions[bot]' -c user.email='41898282+github-actions[bot]@users.noreply.github.com' \
  commit -q -m 'the trial lock, on this runner alone'
