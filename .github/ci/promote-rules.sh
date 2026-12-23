#!/usr/bin/env bash
# Writes the rows of three promotions from trial to active, two from proposed to trial, one demotion to
# proposed and two changed statements, on a hosted runner:
# gragas rule promote or demote for each and gragas rule edit, then gragas preset --apply, since a preset writes an
# active rule otherwise than one on trial. Nothing is
# pushed: the difference under rulebook/ and presets/ is printed as a patch in base64, between two marker
# lines and beside its sha256. From the saved log:
#
#   awk '/END PROMOTION PATCH/{f=0} f{print $NF} /BEGIN PROMOTION PATCH/{f=1}' job.log | base64 -d >promotion.patch
#   sha256sum promotion.patch
#
# Whoever lands it holds that sum to the one the job printed and reads the patch BEFORE git apply. The job
# always ends red once the patch is printed, so it is never read as a check that passed. Run from the
# repository's root after prepare.sh, with the gragas tools.yaml pins. Nothing from the event reaches it.
set -euo pipefail

# gragas holds a rule on trial by the release tags, so the clone needs them and their history.
if [ "$(git rev-parse --is-shallow-repository)" = true ]; then
  git fetch --quiet --unshallow origin
fi
git fetch --quiet --tags origin

# gragas names who made a change in rulebook/history.jsonl, and a runner's git names no one. This is the
# identity the history and the commits already carry.
git config user.name 'Marcus Yavorskyy'
git config user.email '22815456+MarcusYami@users.noreply.github.com'

# A rule is here only when each of its pairs has a green line in a hosted run. The decision is the one for a
# rule whose check reports the bad example and passes the good one.
for rule in gates.hooks.3 postgres.schema.7 tests.admission.11; do
  echo "== $rule"
  gragas rule promote "$rule" --decision proven-trial-rules-go-active --apply
done

# Two proposed rules of strength should, each pair green in a hosted run, move one step: to trial.
for rule in ts.lint.7 react.lint.5; do
  echo "== $rule"
  gragas rule promote "$rule" --decision decide-trial-ts-lint-7-react-lint-5 --apply
done

# A rule whose trial window has passed with no hosted run of its pair goes back to proposed.
echo "== arch.ports.25"
gragas rule demote arch.ports.25 --reason 'its trial window has passed and no hosted run has shown its pair' --apply

# A merge queue is the same gate as a pull request. A statement is changed by gragas, so the history has its
# row. A failed edit is named and the job goes on: the promotions' patch does not hang on it.
statement='Start a workflow only on pull_request or a merge queue'\''s merge_group, a push to main, a nightly schedule for the long runs, manual dispatch, a call from another workflow or a tag push for a release, and on nothing for a push to any other branch.'
gragas rule edit supply.workflows.6 --statement "$statement" --apply ||
  echo "::error::the statement of supply.workflows.6 was not changed"

statement='Only the identity owner keeps accounts, passwords, a login page or an OpenID Connect client, and verifies or signs tokens, never by hand; no service calls it on every request.'
gragas rule edit service.authz.7 --statement "$statement" --apply ||
  echo "::error::the statement of service.authz.7 was not changed"

gragas preset --apply

git add -A -- rulebook presets
patch=$(mktemp "${RUNNER_TEMP:?}/promotion.XXXXXX")
git diff --cached --binary --no-renames --no-ext-diff --no-textconv -- rulebook presets >"$patch"
[ -s "$patch" ] || { echo "::error::the promotions changed nothing"; exit 1; }
git diff --cached --stat --no-renames -- rulebook presets
outside=$(git status --porcelain --untracked-files=all -- . ':(exclude)rulebook' ':(exclude)presets')
if [ -n "$outside" ]; then
  echo "::error::files changed outside rulebook/ and presets/"
  printf '%s\n' "$outside"
fi
sum=$(sha256sum "$patch")
echo "sha256 ${sum%% *}"
echo "-----BEGIN PROMOTION PATCH-----"
base64 "$patch"
echo "-----END PROMOTION PATCH-----"
echo "::error::the patch above is to be read and applied: this job proves nothing"
exit 1
