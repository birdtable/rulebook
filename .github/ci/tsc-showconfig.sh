#!/usr/bin/env bash
# What `tsc --showConfig` prints for the two lines a tsconfig.json can extend: the installed package and a file
# in the project. Each is read in the project, and as a copy of the config files alone, with node_modules linked
# and no src. Prints only; a form that fails does not fail the job.
set -euo pipefail

work=$(mktemp -d)
project=$work/project
mkdir -p "$project/src" "$project/.gragas/presets/tsc"
printf '{"name":"try","version":"0.0.0","private":true,"type":"module"}\n' >"$project/package.json"
printf 'export const greeting: string = "hello";\n' >"$project/src/good.ts"
npm --prefix "$project" install --silent --ignore-scripts --no-audit --no-fund --legacy-peer-deps --save-dev --save-exact \
	typescript@6.0.3 "gragas-rules@github:birdtable/rulebook#v3.0.0"
cp "$project/node_modules/gragas-rules/presets/tsc/tsconfig.json" "$project/.gragas/presets/tsc/tsconfig.json"
tsc=$project/node_modules/typescript/bin/tsc

# config <folder> <extends>
config() {
	printf '{"extends":"%s","include":["src"]}\n' "$2" >"$1/tsconfig.json"
}

# show <name> <folder>
show() {
	local code=0 out=$work/$1.out
	node "$tsc" --showConfig -p "$2/tsconfig.json" >"$out" 2>&1 || code=$?
	printf '== %s: exit %s\n' "$1" "$code"
	head -n 15 "$out"
}

package=gragas-rules/presets/tsc/tsconfig.json
placed=./.gragas/presets/tsc/tsconfig.json

config "$project" "$package"
show package-in-project "$project"
config "$project" "$placed"
show placed-in-project "$project"

mkdir "$work/package-alone" "$work/placed-alone"
ln -s "$project/node_modules" "$work/package-alone/node_modules"
ln -s "$project/node_modules" "$work/placed-alone/node_modules"
config "$work/package-alone" "$package"
show package-alone "$work/package-alone"
mkdir -p "$work/placed-alone/.gragas/presets/tsc"
cp "$project/.gragas/presets/tsc/tsconfig.json" "$work/placed-alone/.gragas/presets/tsc/tsconfig.json"
config "$work/placed-alone" "$placed"
show placed-alone "$work/placed-alone"
