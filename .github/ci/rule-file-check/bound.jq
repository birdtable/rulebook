# The ast-grep entries a rulebook binds for one program kind: those of active and trial rules in the parts the
# project takes, less the rules whose scope or exemption goes by kind and leaves this one out. A scope tag that
# is no kind ends the run, since guessing what it means would miscount. Run with -n -r, the rulebook's tables
# as --slurpfile, --arg kind and --argjson parts.
($scope_tags | group_by(.scope_id) | map({key: .[0].scope_id, value: .}) | from_entries) as $tags
| def kinds($scope; $excluded):
    [($tags[$scope] // [])[] | select(.is_excluded == $excluded)
      | if (.tag_id | startswith("kind.")) then .tag_id[5:]
        else error("scope \($scope) has the tag \(.tag_id), which is no kind") end];
($rules | map(select(.status == "active" or .status == "trial") | {key: .rule_id, value: true}) | from_entries) as $on
| $bindings[]
| select(.tool_id == "ast-grep" and .severity != "off" and $on[.rule_id])
| .rule_id as $rule
| select($rule | split(".")[0] | IN($parts[]))
| select([$rule_scopes[] | select(.rule_id == $rule) | .scope_id] as $mine
    | all($mine[]; . as $s | kinds($s; false) as $in | kinds($s; true) as $out
        | ($in == [] or ($in | index($kind))) and ($out | index($kind) | not)))
| select([$exemptions[] | select(.rule_id == $rule) | .scope_id] as $mine
    | any($mine[]; . as $s | kinds($s; false) | index($kind)) | not)
| .entry
