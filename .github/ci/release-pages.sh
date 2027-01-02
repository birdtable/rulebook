#!/usr/bin/env bash
# The release that README.md and docs/tools/eslint.md name is written here, from the book's version row:
# its number, the oldest gragas that reads it and the plugin versions it locks. Between README.md's two no-cell
# marks, write also names the tools whose pairs get no proof cell, with their counts. release.sh writes the two
# pages for the records' pull request, so nobody types them.
#
# usage, from the repository's root:
#   bash .github/ci/release-pages.sh                     red where a page differs from what write gives
#   bash .github/ci/release-pages.sh write <book> <out>  the two pages of the book in folder <book>, into <out>
set -euo pipefail
. .github/ci/prove.sh

pages=(README.md docs/tools/eslint.md)
v='[0-9]+\.[0-9]+\.[0-9]+'

# released: a page on standard input without its note that it is ahead of the last release, which stands between
# the two marks. A release's own pages are not ahead of it.
released() { sed '/^<!-- ahead-of-release -->$/,/^<!-- \/ahead-of-release -->$/d'; }

# rewrite <book> <page>: that page, on standard output, as the book's release names itself.
rewrite() {
	local version engine lock install raise=()
	version=$(jq -er .version "$1/rulebook/rulebook.json") || return 1
	engine=$(jq -er .min_engine "$1/rulebook/rulebook.json") || return 1
	lock=$(jq -er '.plugins[] | "\(.name)=\(.version)"' "$1/plugins/lock.json") || return 1
	# The line that installs gragas is raised to the oldest that reads the book, and never lowered.
	for install in $(sed -n -E "s#^go install github\.com/birdtable/gragas/cmd/gragas@v($v)\$#\1#p" "$1/$2"); do
		if [ "$(printf '%s\n' "$engine" "$install" | sort -V | head -n 1)" != "$engine" ]; then
			raise+=(-e "s#^(go install github\.com/birdtable/gragas/cmd/gragas@v)${install//./\\.}\$#\1$engine#")
		fi
	done
	sed -E ${raise[@]+"${raise[@]}"} \
		-e "s#^(Release )$v( of this rulebook needs gragas )$v( or later\.)#\1$version\2$engine\3#" \
		-e "s#^(This release needs gragas )$v( or later\.)#\1$engine\2#" \
		-e "s#(--version )$v#\1$version#g" \
		-e "s#(\"version\": ?\")$v(\")#\1$version\2#g" \
		-e "s#(Parts of )$v#\1$version#g" \
		-e "s#(refs/tags/v)$v(\^\{\})#\1$version\2#g" \
		-e "s#^(Release )$v( locks these plugins)#\1$version\2#" \
		"$1/$2" |
		LOCK=$lock awk -F'|' '
			BEGIN {
				n = split(ENVIRON["LOCK"], rows, "\n")
				for (i = 1; i <= n; i++) { split(rows[i], p, "="); locked[p[1]] = p[2] }
			}
			/^##/ { table = ($0 == "### Plugins") }
			table && NF == 4 {
				name = $2
				gsub(/ /, "", name)
				if (name in locked) { print "| " name " | " locked[name] " |"; next }
			}
			{ print }
		'
}

# counted <book>: a page on standard input, with the sentence on the pairs that get no proof cell between its two
# marks. Red where the page lacks a mark. write alone does this, so the counts on main are those of the last release
# and a new pair makes no page differ.
counted() {
	local named sentence
	named=$(unasked_pairs "$1" .github/ci/no-findings.txt |
		jq -r 'group_by(.tool) | map("`\(.[0].tool)` (\(map(.pairs) | add))") | join(", ")') || return 1
	sentence=
	[ -z "$named" ] || sentence="This release holds no proof cell for the example pairs of these tools, whose plugins give gragas no findings; each pair was run through its tool instead: $named."
	SENTENCE=$sentence awk '
		$0 == "<!-- /no-cell -->" { inside = 0; closed = 1 }
		!inside { print }
		$0 == "<!-- no-cell -->" { inside = 1; opened = 1; if (ENVIRON["SENTENCE"] != "") print ENVIRON["SENTENCE"] }
		END { if (!opened || !closed) exit 1 }
	'
}

# agree <book> <out>: red where a page lacks a line that names the release, or differs from the book's.
agree() {
	local page want name red=0
	for want in "README.md:^Release $v of this rulebook needs gragas $v or later\." \
		"README.md:^go install github\.com/birdtable/gragas/cmd/gragas@v$v\$" \
		"README.md:--version $v" "README.md:\"version\": ?\"$v\"" "README.md:Parts of $v" \
		"README.md:^Release $v locks these plugins" \
		"docs/tools/eslint.md:^This release needs gragas $v or later\." "docs/tools/eslint.md:--version $v" \
		"docs/tools/eslint.md:refs/tags/v$v\^\{\}"; do
		if ! grep -q -E -e "${want#*:}" "$1/${want%%:*}"; then
			echo "::error file=${want%%:*}::no line of the page matches: ${want#*:}"
			red=1
		fi
	done
	# The table holds one row for each locked plugin, and no other.
	name=$(jq -er '.plugins[].name' "$1/plugins/lock.json" | sort) || return 1
	want=$(awk -F'|' '/^##/ { table = ($0 == "### Plugins") }
		table && NF == 4 && $3 ~ /[0-9]+\.[0-9]+\.[0-9]+/ { gsub(/ /, "", $2); print $2 }' "$1/README.md" | sort)
	if [ "$name" != "$want" ]; then
		echo "::error file=README.md::the plugin table's rows are not the plugins that plugins/lock.json locks"
		red=1
	fi
	for page in "${pages[@]}"; do
		mkdir -p "$2/$(dirname "$page")"
		rewrite "$1" "$page" >"$2/$page" || return 1
		if ! diff "$1/$page" "$2/$page"; then
			echo "::error file=$page::the page names another release than rulebook/rulebook.json: the lines above"
			red=1
		fi
	done
	return "$red"
}

if [ "${1:-}" = write ]; then
	[ "$#" = 3 ] || { echo "::error::give write a book's folder and an output folder"; exit 1; }
	for page in "${pages[@]}"; do
		mkdir -p "$3/$(dirname "$page")"
		if [ "$page" = README.md ]; then
			rewrite "$2" "$page" | released | counted "$2" >"$3/$page" ||
				{ echo "::error file=$page::the page lacks a no-cell mark"; exit 1; }
		else
			rewrite "$2" "$page" | released >"$3/$page"
		fi
	done
	exit 0
fi
[ "$#" = 0 ] || { echo "::error::the one argument is write"; exit 1; }

# The plants: the check has to be red over each before its green over the repository counts.
work=$(mktemp -d "${TMPDIR:-/tmp}/release-pages.XXXXXX")
# plant <page> <sed expression>: a copy of the book and its pages with that edit, which has to change the
# page and has to turn the check red.
plant() {
	local copy
	copy=$(mktemp -d "$work/plant.XXXXXX")
	mkdir -p "$copy/docs/tools" "$copy/rulebook" "$copy/plugins"
	cp README.md "$copy/README.md"
	cp docs/tools/eslint.md "$copy/docs/tools/eslint.md"
	cp rulebook/rulebook.json "$copy/rulebook/"
	cp plugins/lock.json "$copy/plugins/"
	sed -E "$2" "$1" >"$copy/$1"
	if cmp -s "$1" "$copy/$1"; then
		echo "::error::the plant changes nothing: $2"
		exit 1
	fi
	if agree "$copy" "$copy/out" >/dev/null; then
		echo "::error::the plant passed: $1: $2"
		exit 1
	fi
}
plant README.md "s#^Release $v of this#Release 0.0.1 of this#"
plant README.md "s#(or later\.)\$#or newer.#"
plant README.md "s#(cmd/gragas@v)$v\$#\10.0.1#"
plant README.md "s#(--version )$v( \\\\)\$#\10.0.1\2#"
plant README.md "s#(\"version\": ?\")$v#\10.0.1#"
plant README.md "s#Parts of $v#Parts of 0.0.1#"
plant README.md "s#^Release $v locks#Release 0.0.1 locks#"
plant README.md "s#^\| eslint \| $v \|#| eslint | 0.0.1 |#"
plant README.md "/^\| zizmor \|/d"
plant docs/tools/eslint.md "s#^(This release needs gragas )$v#\10.0.1#"
plant docs/tools/eslint.md "s#(--version )$v( \\\\)\$#\10.0.1\2#"
plant docs/tools/eslint.md "s#(refs/tags/v)$v#\10.0.1#"


# A page ahead of the last release says so between the two marks, and what write gives holds none of that.
ahead=$(mktemp -d "$work/ahead.XXXXXX")
mkdir -p "$ahead/docs/tools" "$ahead/rulebook" "$ahead/plugins"
cp rulebook/rulebook.json "$ahead/rulebook/"
cp plugins/lock.json "$ahead/plugins/"
mkdir -p "$ahead/rulebook/a/b/rules"
printf '{"id":"x.y.%s","status":"active","bindings":[{"tool":"goreleaser","pair":1}]}\n' 1 2 >"$ahead/rulebook/a/b/rules/c.jsonl"
for page in "${pages[@]}"; do
	{ printf '%s\n' '<!-- ahead-of-release -->' 'planted-note' '<!-- /ahead-of-release -->'; cat "$page"; } >"$ahead/$page"
done
bash .github/ci/release-pages.sh write "$ahead" "$ahead/out"
if ! grep -q -F 'each pair was run through its tool instead: `goreleaser` (2).' "$ahead/out/README.md"; then
	echo "::error file=README.md::what write gives does not name the tools whose pairs get no proof cell"
	exit 1
fi
for page in "${pages[@]}"; do
	if grep -q -e 'ahead-of-release' -e 'planted-note' "$ahead/out/$page"; then
		echo "::error file=$page::what write gives holds the note that the page is ahead of the release"
		exit 1
	fi
done

agree . "$work/pages"
