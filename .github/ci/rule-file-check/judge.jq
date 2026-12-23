# What one `gragas check --json` of a made-up project says of ast-grep, as {lines, red}: lines are printed, and
# any red ends the run red. Run with -n and:
#   --slurpfile answer  the check over the project with the placed folder named
#   --slurpfile probe   the check over the same project with sgconfig.yml naming an empty folder
#   --slurpfile runs    the journal runs that the answer's check added
#   --rawfile bound     the entries the rulebook binds for the kind, one on a line
#   --rawfile placed    the ids in the placed rules.yml, one on a line
#   --arg project       "release" (no rules of its own) or "own" (with .gragas/presets/ast-grep/project.json)
#   --argjson bytes     the size of the placed rules.yml
#   --argjson end       when that check ended, in ns since the epoch
def list: split("\n") | map(select(. != "")) | unique;
def document: type == "object" and .command == "check" and (.findings | type) == "array"
  and (.not_checked | type) == "array";
# the entries check names as missing from the rule files: the ones it judges rule by rule
def missing: [.findings[] | (.msg // "") | capture("\\(ast-grep (?<k>[^)]+)\\): no rule file has the id ").k]
  | unique;
def secs: (. / 1e6 | floor) / 1000;

($answer[0]) as $a | ($probe[0]) as $p
| if ($a | document | not) or ($p | document | not)
  then {lines: [], red: ["an answer is no check document, so nothing was counted"]}
  else
    ($bound | list) as $b | ($placed | list) as $f
    | ($b - ($b - $f)) as $held
    | ($p | missing) as $judged
    | ($a | missing) as $lost
    # A row that names no tool counts too: check writes such rows when it could not compare the placed files
    # with the release, and the run would then hold nothing.
    | [$a.not_checked[]
        | select(.tool == "ast-grep" or (.tool // "") == "" or ((.msg // "") | test("presets/ast-grep/")))] as $nc
    | [$a.findings[] | select(((.file // "") + " " + (.msg // "")) | test("presets/ast-grep/rules\\.yml"))] as $differs
    | [$runs[0][] | select(.run | startswith("read-"))
        | (.run | capture("^read-(?<ns>[0-9]+)-[0-9a-f]{8}$") // {ns: null}).ns] as $ids
    | ([$ids[] | select(. != null) | tonumber] | sort) as $starts
    | [range($starts | length) as $i | (($starts[$i + 1] // $end) - $starts[$i]) | secs] as $gaps
    | (if $starts == [] then 0 else ($end - $starts[0]) | secs end) as $part
    | {
        lines: ([
          "bound \($b | length), held by the placed file \($held | length), judged rule by rule \($judged | length)",
          "not checked: \($nc | length) row(s)",
          "read runs \($starts | length), longest gap \($gaps | max // 0) s, ast-grep part \($part) s"
        ]
        + [$nc[] | "  not checked: \(.msg)"]
        + (if ($judged | length) < ($b | length)
           then ["check judges a rule only at rung 0: \(($b - $judged) | length) bound rule(s) are held by the file's bytes alone (not red until that is ruled)"]
           else [] end)
        + (if $part > 30 then ["THE AST-GREP PART TOOK MORE THAN 30 s: \($part) s"] else [] end)),
        red: ([
          (if ($b | length) == 0 then "no rule was counted: the rulebook binds none for this kind" else empty end),
          (if ($held | length) != ($b | length)
           then "bound but not in the placed file: \(($b - $f) | join(", "))" else empty end),
          (if ($nc | length) > 0 then "\($nc | length) not-checked row(s) of ast-grep or of no tool" else empty end),
          (if ($differs | length) > 0 then "check finds the placed rules.yml differing: \($differs[0].msg)" else empty end),
          (if ($lost | length) > 0 then "check finds no rule file with the id of: \($lost | join(", "))" else empty end),
          (if ($ids | any(. == null)) then "a read run's id does not parse, so its call was not timed" else empty end),
          (if $project == "own" and ($starts | length) < 2
           then "\($starts | length) read run(s): the release's file and the merged one are each a read" else empty end),
          (if $project == "own" and ([($a.own // [])[] | select(.key == "made-up-own-rule")] | length) == 0
           then "the project's own rule is not listed, so the merged file was not read" else empty end),
          (if ($judged | length) > 0 and ($starts | length) - 1 < (($bytes / 32768) | ceil)
           then "\($starts | length) read run(s) for a rule file of \($bytes) bytes: fewer than its parts of 32 KiB and the empty read" else empty end),
          (range($gaps | length) | select($gaps[.] > 15)
           | "over 15 s: \($gaps[.]) s for one read, plan and entries together: weigh it before calling it a fault")
        ])
      }
  end
