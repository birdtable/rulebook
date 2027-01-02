# shellcheck shell=bash
# For a trial alone, never landed: what a sample holds of the ESLint preset and its parser, printed at three points.
# It prints and never fails a job.

trial_preset() {
	local file=$1
	if [ ! -f "$file" ]; then
		echo "not there: $file"
		return 0
	fi
	sha256sum "$file"
	echo "import lines:"
	grep -n -E "^(import |export .* from )|await import\(" "$file" | cut -c1-200 || echo "(none)"
	echo ".astro lines, with what stands round them:"
	grep -n -B6 -A6 -F '.astro' "$file" | cut -c1-200 | head -80 || echo "(none)"
}

# trial_look <sample name> <point>
trial_look() {
	local folder=$work/$1 home=$work/home-$1 file
	echo "=== trial look: $1, $2"
	echo "-- the placed preset"
	trial_preset "$folder/.gragas/presets/eslint/eslint.config.mjs"
	echo "-- the release's preset under node_modules"
	if [ -d "$folder/node_modules/gragas-rules" ]; then
		while IFS= read -r file; do trial_preset "$file"; done \
			< <(find -L "$folder/node_modules/gragas-rules" -name eslint.config.mjs -path '*eslint*' -not -path '*/gragas-rules/node_modules/*')
	else
		echo "no node_modules/gragas-rules"
	fi
	if [ -e "$folder/node_modules/astro-eslint-parser" ]; then
		echo "node_modules/astro-eslint-parser is there"
	else
		echo "node_modules/astro-eslint-parser is NOT there"
	fi
	echo "-- git ls-files"
	git -C "$folder" ls-files || true
	echo "-- files outside node_modules, and in the sample's home, that hold astro-eslint-parser"
	grep -r -n -I -F --exclude-dir=node_modules --exclude-dir=.git astro-eslint-parser "$folder" "$home" | cut -c1-220 | head -120 || true
	echo "=== end of trial look: $1, $2"
	return 0
}
