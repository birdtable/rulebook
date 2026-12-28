#!/usr/bin/env bash
# Every rule in force, active or on trial, names one or two subjects, and each of them is a tag of the
# subject dimension. A proposed rule needs none until it goes on trial. Run from the repository's root.
set -euo pipefail

subjects=$(jq -sc 'map(select(.dimension_id == "subject") | .tag_id)' rulebook/tags.jsonl)
[ "$subjects" != "[]" ] || { echo "::error::subjects: rulebook/tags.jsonl holds no subject"; exit 1; }

bad=$(find rulebook -path '*/rules/*.jsonl' -exec cat {} + | jq -r --argjson known "$subjects" '
	select(.status == "active" or .status == "trial")
	| . as $rule
	| [(.tags // [])[] | select(startswith("subject."))] as $named
	| if ($named | length) < 1 or ($named | length) > 2 then "\($rule.id): names \($named | length) subjects, not one or two"
	  elif ($named - $known) != [] then "\($rule.id): no such subject: \($named - $known | join(", "))"
	  else empty end')
if [ -n "$bad" ]; then
	printf '%s\n' "$bad"
	echo "::error::subjects: a rule in force names one or two of the subjects in rulebook/tags.jsonl"
	exit 1
fi
echo "subjects: every rule in force names one or two"
