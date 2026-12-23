# What one `gragas check --json` of a made-up project says of ast-grep, as {lines, red, known}: lines are
# printed, any red ends the run red, and known marks an answer that is no red and still does not hold the
# project's rules. Run with -n and:
#   --slurpfile answer  the check over the project with the placed folder named
#   --slurpfile runs    the journal runs that the check added
#   --rawfile bound     the entries the rulebook binds for the kind, one on a line
#   --rawfile placed    the ids in the placed rules.yml, one on a line
#   --arg project       "release" (no rules of its own) or "own" (with .gragas/presets/ast-grep/project.json)
#   --arg release       the release's version
#   --arg found         what ast-grep --version prints
#   --argjson end       when that check ended, in ns since the epoch
def list: split("\n") | map(select(. != "")) | unique;
def document: type == "object" and .command == "check" and (.findings | type) == "array"
  and (.not_checked | type) == "array";
def secs: (. / 1e6 | floor) / 1000;
# The rows of no tool that may pass, each by its whole text and once: none says anything of the placed files.
def passing: [
  "names: no list named, so the names check did not run",
  "gragas names rules were not checked: no names list was given: set the names-file key or GRAGAS_NAMES_FILE",
  "archived: not checked on this machine: no later release of the rulebook is read here",
  "tool versions: not checked against the tested set, in which the release names no tool: found " + $found,
  "gragas os-files rules were not checked: arch.ports.24 binds the os-files key, which no check below a pin judges"
];
# The known limit: a project with rules of its own has a rule file too large to be read entry by entry. It is
# the whole row, in which the size in bytes alone is not fixed.
def limit:
  ("the entries of .gragas/presets/ast-grep/rules.yml for the target source were not held to release " + $release
    + "'s: ast-grep could not read the config: the read failed (round 0): the plugin's call went over its limit of entries: ")
    as $head
  | " bytes, over 65536; the whole request is capped, so make the config and its files smaller, or have the plugin read fewer"
    as $tail
  | (.tool // "") == "" and ((.msg // "")
    | startswith($head) and endswith($tail)
      and (ltrimstr($head) | rtrimstr($tail) | test("^[0-9]+$") and tonumber > 65536));

($answer[0]) as $a
| if ($a | document | not)
  then {lines: [], red: ["the answer is no check document, so nothing was counted"], known: false}
  else
    ($bound | list) as $b | ($placed | list) as $f
    | ($b - ($b - $f)) as $in
    | [$a.not_checked[] | select((.tool // "") == "" and (.msg as $m | any(passing[]; . == $m)))] as $passed
    # A row that names no tool counts: check writes such rows when it could not compare the placed files with
    # the release, and the run would then hold nothing.
    | [$a.not_checked[]
        | select(.tool == "ast-grep" or (.tool // "") == "" or ((.msg // "") | test("presets/ast-grep/")))] as $all
    | [$passed | group_by(.msg)[] | select(length > 1) | .[0]] as $twice
    | (($all - $passed) + $twice) as $counted
    | [$counted[] | select(limit)] as $limit
    | ($project == "own" and ($limit | length) == 1) as $known
    | (if $known then $counted - $limit else $counted end) as $nc
    # the placed rule file, and the project's own beside it: a refused merge and a rule turned off name that one
    | [$a.findings[] | select(((.entity // "") + " " + (.msg // "")) | test("presets/ast-grep/"))] as $differs
    | [$a.findings[] | (.msg // "") | capture("\\(ast-grep (?<k>[^)]+)\\): no rule file has the id ").k] as $lost
    | [$runs[0][] | select(.run | startswith("read-"))
        | (.run | capture("^read-(?<ns>[0-9]+)-[0-9a-f]{8}$") // {ns: null}).ns] as $ids
    | ([$ids[] | select(. != null) | tonumber] | sort) as $starts
    | [range($starts | length) as $i | (($starts[$i + 1] // $end) - $starts[$i]) | secs] as $gaps
    | {
        known: $known,
        lines: ([
          "bound \($b | length), in the placed file \($in | length)",
          "not checked: \($nc | length) row(s)"
        ]
        + [$nc[] | "  not checked: \(.msg)"]
        + [$passed[] | "  passed: \(.msg)"]
        + [$a.findings[] | "  finding: \(.msg)"]
        + (if $project == "release"
           then ["check judges none of these rules one by one: they are held by the file's bytes alone"]
           else [$limit[] | "  KNOWN LIMIT, the rules are NOT held to the release one by one: \(.msg)"] end)
        + (if $project == "own" and $starts != [] and (($end - $starts[0]) | secs) > 30
           then ["THE AST-GREP PART TOOK MORE THAN 30 s: \(($end - $starts[0]) | secs) s"] else [] end)
        + (if $starts != []
           then ["read runs \($starts | length), longest gap \($gaps | max) s, ast-grep part \(($end - $starts[0]) | secs) s"]
           else [] end)),
        red: ([
          (if ($b | length) == 0 then "no rule was counted: the rulebook binds none for this kind" else empty end),
          (if ($in | length) != ($b | length)
           then "bound but not in the placed file: \(($b - $f) | join(", "))" else empty end),
          (if ($nc | length) > 0 then "\($nc | length) not-checked row(s) of ast-grep or of no tool" else empty end),
          (if ($differs | length) > 0
           then "\($differs | length) findings of ast-grep's placed files, the first: \($differs[0].msg)" else empty end),
          (if ($lost | length) > 0 then "check finds no rule file with the id of: \($lost | join(", "))" else empty end),
          (if $project == "release" and ($ids | length) > 0
           then "a plugin read ran in a project with no rules of its own" else empty end),
          # with the known limit's row gone, the case is judged in full
          (if $project == "own" and ($known | not) and ($starts | length) < 2
           then "\($starts | length) read run(s): the release's file and the merged one are each a read" else empty end),
          (if $project == "own" and ($known | not)
             and ([($a.own // [])[] | select(.key == "made-up-own-rule")] | length) == 0
           then "the project's own rule is not listed, so the merged file was not read" else empty end),
          (if $project == "own" and ($f | index("made-up-own-rule") | not)
           then "the project's own rule is not in the merged file" else empty end),
          (if ($ids | any(. == null)) then "a read run's id does not parse, so its call was not timed" else empty end),
          (range($gaps | length) | select($project == "own" and $gaps[.] > 15)
           | "over 15 s: \($gaps[.]) s for one read, plan and entries together: weigh it before calling it a fault")
        ])
      }
  end
