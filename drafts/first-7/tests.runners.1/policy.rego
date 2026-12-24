package rules

import rego.v1

taskfile if data.conftest.file.name in {"Taskfile.yml", "Taskfile.yaml"}

tiers := {"pre-commit", "pre-push", "full"}

text(cmd) := cmd if is_string(cmd)

text(cmd) := cmd.cmd if is_object(cmd)

lines contains [tier, line] if {
	some tier in tiers
	some cmd in input.tasks[tier].cmds
	joined := replace(text(cmd), "\\\n", " ")
	some line in split(joined, "\n")
}

start := `(^|&&|\|\||;)\s*([A-Z_]+=\S*\s+)*`

tests(line) if {
	regex.match(concat("", [start, `go\s+test(\s|$)`]), line)

	# go test with no package named is never taken from the cache.
	regex.match(`\sgo\s+test\s([^&|;]*\s)?([^-\s][^\s=]*/\S*|\.\S*|all)(\s|$)`, concat("", [" ", line]))
}

tests(line) if regex.match(concat("", [start, `(go\s+tool\s+(-modfile=\S+\s+)?)?gotestsum(\s|$)`]), line)

# What go test never takes from its cache, and what runs no test.
uncached(line) if regex.match(`(^|\s)--?(test\.)?(count|shuffle|fuzz|bench)(=|\s)|(^|\s)-(c|list)(\s|=|$)`, line)

uncached(line) if regex.match(`GOFLAGS=\S*-count`, line)

# A variable may hold the flag, so such a line is not judged.
unread(line) if contains(line, "{{")

unread(line) if contains(line, "$")

everywhere if contains(object.get(object.get(input, "env", {}), "GOFLAGS", ""), "-count")

deny_tests_runners_1 contains msg if {
	taskfile
	not everywhere
	some pair in lines
	line := pair[1]
	tests(line)
	not uncached(line)
	not unread(line)
	not contains(object.get(object.get(input.tasks[pair[0]], "env", {}), "GOFLAGS", ""), "-count")
	msg := sprintf("tests.runners.1: task %s runs tests from the cache; add -count=1", [pair[0]])
}
