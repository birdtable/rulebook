#!/usr/bin/env bash
# A trial, never merged: makes the release this commit's sources would give, scans it with the
# repository's own .gitleaks.toml, and says for each finding the scan rule, the file and where in the
# bundle it stands. Never a value: the scan runs redacted, its output and report stay on the runner, and a
# binding's value is shown only as the first twelve digits of its sha256.
#
# Green when the list equals the expected one below, red when it differs, and red by its own message when
# no bundle was made or the scan did not run. It tags nothing and uploads nothing.
set -euo pipefail
# gragas reads no settings file below a folder its group can write, so what this makes is the owner's alone.
umask 022

# The release before this one: its tag, and the tag object that is pushed under it.
previous_tag=v1.5.0
previous_object=ccc8846eabe6c113758e20ed36bc7263cf31e226

# Expected findings, one a line: the rulebook rule, and the value's short digest.
expected='aws.iam.2 446477bc606b
dynamodb.keys.1 37d6a7946b5e
dynamodb.keys.1 d1f49364eb92
tests.admission.5 2b7213bc793c
tests.admission.5 4f94edd10e03
tests.generated.3 244ff881d9e9
tests.isolation.1 90a5e4cc3f27
tests.isolation.10 788444fab522
ts.lint.3 b11f4b32f035'

fail() {
	echo "::error::$1"
	exit 1
}

root=$PWD
work=$(mktemp -d "${RUNNER_TEMP:?}/scan.XXXXXX")

# The release before is its tag's tree, and only when the tag is the pinned object.
git fetch -q --no-tags https://github.com/birdtable/rulebook "refs/tags/$previous_tag:refs/tags/$previous_tag"
object=$(git rev-parse --verify -q "refs/tags/$previous_tag") || object=
[ "$object" = "$previous_object" ] || fail "the tag $previous_tag is '${object:-missing}', not the pinned $previous_object"
mkdir "$work/previous" "$work/releases"
git archive "$previous_object" | tar -x -C "$work/previous"

# What gragas says of a release it made is not printed: only what it says when it makes none.
code=0
gragas release --previous "$work/previous" --releases "$work/releases" --apply >"$work/made" 2>&1 || code=$?
[ "$code" = 0 ] || {
	cat "$work/made"
	fail "no bundle was made: gragas release ended $code"
}
made=("$work/releases"/*)
[ "${#made[@]}" = 1 ] && [ -f "${made[0]}/bundle.json" ] || fail "no bundle was made: release wrote no one folder with a bundle.json"
bundle=${made[0]}/bundle.json

gitleaks_version=8.30.1
gitleaks_sha256=551f6fc83ea457d62a0d98237cbad105af8d557003051f41f3e7ca7b3f2470eb
curl -fsSL --retry 3 -o "$work/gitleaks.tar.gz" \
	"https://github.com/gitleaks/gitleaks/releases/download/v$gitleaks_version/gitleaks_${gitleaks_version}_linux_x64.tar.gz"
echo "$gitleaks_sha256  $work/gitleaks.tar.gz" | sha256sum -c -
tar -xzf "$work/gitleaks.tar.gz" -C "$work" gitleaks

# 3 says findings, so that a scan that failed is not read as one.
code=0
(cd "${made[0]}" && "$work/gitleaks" dir . --config "$root/.gitleaks.toml" --redact --no-banner --exit-code 3 \
	--report-format json --report-path "$work/leaks.json") >"$work/scan.log" 2>&1 || code=$?
case $code in
0 | 3) ;;
*)
	cat "$work/scan.log"
	fail "the scan did not run: gitleaks ended $code"
	;;
esac
count=$(jq -er 'length' "$work/leaks.json") || fail "the scan did not run: it wrote no report"
[ "$code" = 0 ] || [ "$count" != 0 ] || fail "the scan did not run to its end: findings by its exit, none in its report"
echo "findings: $count"

: >"$work/found"
while IFS=$'\t' read -r scan_rule file n; do
	if [ "$file" != bundle.json ]; then
		echo "$scan_rule $file:$n"
		echo "other $file $scan_rule" >>"$work/found"
		continue
	fi
	# The line's member name, and the top-level member it stands in.
	field=$(awk -v n="$n" 'NR == n { if (match($0, /^ *"[a-z_0-9]+":/)) { f = substr($0, RSTART, RLENGTH); gsub(/[ ":]/, "", f); print f } else print "element"; exit }' "$bundle")
	member=$(awk -v n="$n" 'NR <= n && /^  "[a-z_0-9]+":/ { split($0, p, "\""); m = p[2] } NR == n { print m; exit }' "$bundle")
	# The rule and tool of the object that holds the line: at its indent, before the object ends.
	ids=$(awk -v n="$n" '
		NR == n { match($0, /^ */); depth = RLENGTH; next }
		NR > n {
			match($0, /^ */)
			if (RLENGTH < depth) exit
			if (RLENGTH == depth && /^ *"(rule|tool)": *"[^"]*",?$/) { split($0, p, "\""); printf "%s=%s ", p[2], p[4] }
		}' "$bundle")
	rule=
	[[ $ids =~ rule=([^ ]+) ]] && rule=${BASH_REMATCH[1]}
	digest=-
	if [ "$field" = key ]; then
		digest=$(awk -v n="$n" 'NR == n' "$bundle" | sed -n 's/^ *"key": *"\(.*\)",\{0,1\}$/\1/p' | tr -d '\n' | sha256sum | cut -c1-12)
	fi
	echo "$scan_rule $file:$n member=$member field=$field $ids digest=$digest"
	if [ "$field" = key ] && [ -n "$rule" ]; then
		echo "$rule $digest" >>"$work/found"
	else
		echo "other $file $scan_rule member=$member field=$field rule=${rule:--}" >>"$work/found"
	fi
done < <(jq -r '.[] | [.RuleID, .File, .StartLine] | @tsv' "$work/leaks.json")

printf '%s\n' "$expected" | LC_ALL=C sort >"$work/expected"
LC_ALL=C sort -o "$work/found" "$work/found"
more=$(LC_ALL=C comm -13 "$work/expected" "$work/found")
less=$(LC_ALL=C comm -23 "$work/expected" "$work/found")
if [ -z "$more$less" ]; then
	echo "the same nine"
	exit 0
fi
printf 'more than the nine:\n%s\n' "${more:-(none)}"
printf 'less than the nine:\n%s\n' "${less:-(none)}"
fail "the list differs from the nine"
