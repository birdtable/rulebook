#!/usr/bin/env bash
# The mark of a set's rules on a made-up TypeScript project set up as a user would, on the committed book: the rules
# bind a project that declares the mark, and no other. The same bad files stand with the mark and without it, so the
# end 0 without it is not from files that are in order. The policies gragas placed are counted in every state.
#
# The files of the pairs stand in a folder of the project, so its own package.json stays as the set-up wrote it.
#
# It approves plugins, so it runs on a hosted runner alone.
# usage, from the repository's root: bash .github/ci/hosted-documents-sample.sh readme|contract
set -euo pipefail
. .github/ci/gragas-tries-lib.sh
guard hosted-documents-sample.sh
. .github/ci/gragas-project.sh
. .github/ci/samples-lib.sh
. .github/ci/pins.sh

set=${1:?say readme or contract}
case $set in
readme) mark=readme-exports at=packages/forms rules=(ts.packages.2) placed=2 sample_follows=part:ts,kind:cli ;;
contract) mark=tool-contract at=api rules=(service.contract.27 service.contract.28) placed=3 sample_follows=part:ts,part:service,kind:service ;;
*)
	echo "::error::no set is called $set"
	exit 1
	;;
esac

# In place of gragas-project.sh's own: the sample follows the part that holds the rules.
follow_words() { echo "--tags $sample_follows"; }

work=$(mktemp -d "${RUNNER_TEMP:?}/documents.XXXXXX")
root=$PWD
pairs=$root/rulebook/pairs
pinned_node "$work"
samples_setup

folder=$work/project
set_up "$folder" ts conftest
home=$work/home-project
pin=$folder/.gragas/pin.json
cp "$pin" "$work/pin.before"
failed=0

# held <what> <is> <wanted>: prints both, and notes a difference without an end.
held() {
	echo "$1: $2, wanted $3"
	[ "$2" = "$3" ] || { echo "::error::$1: $2, wanted $3"; failed=1; }
}
# says <file> <words>: yes where the tool's answer holds them, its lines joined.
says() {
	if tr -s '[:space:]' ' ' <"$1" | grep -q -F -- "$2"; then echo yes; else echo no; fi
}
# The plants: words broken over two lines are found, and others are not.
printf 'one two\n  three\n' >"$work/planted"
held "a planted answer" "$(says "$work/planted" "two three") $(says "$work/planted" "two four")" "yes no"

# policies: how many policies of the set's rules gragas placed.
policies() {
	local rule n=0
	for rule in "${rules[@]}"; do
		n=$((n + $(find "$folder/.gragas/presets" -name "${rule//./_}_*.rego" -type f | wc -l)))
	done
	echo "$n"
}
# state <name> <mark or none> <policies>: the good project with that mark or with none, and its presets.
state() {
	echo "== $1, mark: $2"
	git -C "$folder" reset -q --hard base
	if [ "$2" = none ]; then
		cp "$work/pin.before" "$pin"
	else
		jq --arg mark "mark:$2" '.tags += [$mark]' "$work/pin.before" >"$pin"
	fi
	jq -c '{tags}' "$pin"
	gg "$folder" preset --apply
	held "$1, policies placed" "$(policies)" "$3"
}
# judge <name> <conftest's end> [<words wanted>]...: the gate's line over the committed state, as a project's CI runs
# it. With no words, none of the rules may say anything.
judge() {
	local name=$1 want=$2 code=0 out=$work/conftest.out words rule
	shift 2
	committed "$folder" "$name"
	: >"$out"
	if [ -f "$folder/.gragas/presets/conftest/run.sh" ]; then
		in_project "$folder" "$home" sh .gragas/presets/conftest/run.sh >"$out" 2>&1 || code=$?
	else
		echo "gragas placed no script of Conftest: no rule of it binds here"
	fi
	cat "$out"
	held "$name, conftest ended" "$code" "$want"
	for words; do held "$name, says: $words" "$(says "$out" "$words")" yes; done
	[ "$#" = 0 ] || return 0
	for rule in "${rules[@]}"; do held "$name, $rule says anything" "$(says "$out" "$rule:")" no; done
}
# lay <pair>: that pair's files, in the folder of the set.
lay() {
	mkdir -p "$folder/$at"
	cp -R "$pairs/$1/." "$folder/$at/"
}
# tried <name> <pair's side> [<words wanted>]...: the state with the mark and those files, judged. Words make it red.
tried() {
	local name=$1 side=$2 end=0
	shift 2
	[ "$#" = 0 ] || end=1
	state "$name" "$mark" "$placed"
	lay "$side"
	judge "$name" "$end" "$@"
}

# Without the mark, each bad side by itself.
for rule in "${rules[@]}"; do
	for bad in "$pairs/$rule"/*/bad; do
		name="${bad#"$pairs/"}, not declared"
		state "$name" none 0
		lay "${bad#"$pairs/"}"
		judge "$name" 0
	done
done

case $set in
readme)
	tried "a README that names every subpath" ts.packages.2/1/good
	tried "a README that leaves one out" ts.packages.2/1/bad \
		"ts.packages.2: ./packages/forms/README.md does not name what the exports of package.json open: ./date/field"
	tried "a README that names one too many" ts.packages.2/2/bad \
		"ts.packages.2: ./packages/forms/README.md names what the exports of package.json do not open: ./slider"
	;;
contract)
	tried "a contract and its README that agree" service.contract.27/1/good
	tried "a README that leaves a tool out" service.contract.27/1/bad \
		"service.contract.27: the table of tools in ./api/README.md lacks orders_refund"
	tried "a contract behind the newest change" service.contract.27/2/bad \
		"service.contract.27: the newest change in ./api/README.md is 1.3.0, and contract in ./api/tool-contract.json is"
	tried "a reference to nothing" service.contract.28/1/bad \
		"service.contract.28: ./api/tool-contract.json holds no value at #/shapes/refunds"
	state "the mark and no contract" "$mark" "$placed"
	judge "the mark and no contract" 1 \
		"service.contract.27: no tool-contract.json is there, and the project declares the mark tool-contract" \
		"service.contract.28: no tool-contract.json is there, and the project declares the mark tool-contract"
	;;
esac

exit "$failed"
