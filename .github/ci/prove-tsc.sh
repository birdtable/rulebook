#!/usr/bin/env bash
# gragas prove for every rule with a tsc binding and a pair. typescript comes from the lock file in
# pairs-tools/ with no install script run. Run from the repository's root by pairs.yml, after prepare.sh, on
# the node tools.yaml pins. Nothing from the event reaches this script.
set -eo pipefail
. .github/ci/pins.sh
. .github/ci/prove.sh
want=$(pin node)
if [ "$(node --version)" != "v$want" ]; then
  echo "::error file=tools.yaml::node is $(node --version), not the pinned v$want"; exit 1
fi
work=$(mktemp -d "${RUNNER_TEMP:?}/prove.XXXXXX")
cp .github/ci/pairs-tools/package.json .github/ci/pairs-tools/package-lock.json "$work/"
npm ci --prefix "$work" --ignore-scripts --legacy-peer-deps --no-audit --no-fund --registry=https://registry.npmjs.org/
bin=$work/node_modules/typescript/bin/tsc
read -r _ version < <(node "$bin" --version)
echo "tsc $version"
name_tool tsc "$version" "$bin"
# tsc is a script that runs as node, and gragas leaves out of a run's PATH every folder another account could
# write to, as a hosted runner's tool folders are. So the job's own node is copied into a folder of this run.
mkdir -m 700 "$work/node"
cp "$(command -v node)" "$work/node/node"
chmod 700 "$work/node/node"
export PATH="$work/node:$PATH"
# gragas prove looks for typescript in node_modules at the root of the project it proves, so the pinned one
# stands there too, on the runner alone.
if [ -e node_modules/typescript ]; then echo "::error::node_modules/typescript is here before this job put it"; exit 1; fi
mkdir -p node_modules
cp -R "$work/node_modules/typescript" node_modules/

# What a reader of a failed run needs, printed whether it fails or not: what gragas lists for tsc, whether the
# copied node starts with its own folder alone on the PATH, and the modes of that folder and all above it.
echo "gragas tools, tsc's lines:"
gragas tools | grep -w tsc || echo "none"
gragas tools --json | jq -c '{word, unserved, tsc: [.tools[] | select(.tool == "tsc") | {tool, tested, plugin}]}' || true
echo "node from $work/node alone: $(env PATH="$work/node" node --version 2>&1 || true)"
dir=$work/node
while :; do
  stat -c '%a %n' "$dir"
  if [ "$dir" = / ]; then break; fi
  dir=$(dirname "$dir")
done

failed=0
prove_tool tsc || failed=1
if [ "$failed" = 1 ]; then
  # Only the text answer says why a tool was not run. Without --apply it writes nothing.
  mapfile -t rules < <(jq -rn --slurpfile r rulebook/rules.jsonl --slurpfile b rulebook/bindings.jsonl \
    '($r | map(select(.status == "active" or .status == "trial") | .rule_id)) as $on
    | [$b[] | select(.tool_id == "tsc" and .pair != null and (.rule_id as $id | $on | index($id))) | .rule_id] | unique[]')
  echo "the same prove without --json:"
  gragas prove "${rules[@]}" --level isolated || true
fi

# The same pairs by tsc itself, beside gragas, whatever the prove said.
.github/ci/tsc-pairs.sh "$bin" || failed=1
exit "$failed"
