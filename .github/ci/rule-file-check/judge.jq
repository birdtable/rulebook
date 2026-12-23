# What one `gragas check --json` of a made-up project says of ast-grep, as {lines, red, known}: lines are
# printed, any red ends the run red, and known marks an answer that is no red and still does not hold the
# project's rules. Run with -n and:
#   --slurpfile answer  the check over the project with the placed folder named
#   --slurpfile runs    the journal runs that the check added
#   --rawfile bound     the entries the rulebook binds for the kind, one on a line
#   --rawfile placed    the ids in the placed rules.yml, one on a line
#   --rawfile nul       the project's tracked files that hold a NUL byte, one on a line
#   --arg wasm          the path of the installed plugin's program in the project
#   --arg project       "release" (no rules of its own) or "own" (with .gragas/presets/ast-grep/project.json) or "beside"
#                       (its own rules in a folder of its own, named beside the placed one under ruleDirs)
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
  # the installed plugin's own program, which `plugin add` leaves tracked
  "gragas counts: 1 files begin as ones a secret scanner does not read, so its ignore comments were not counted in them: " + $wasm,
  # the names row names no file, so it passes only where the one such file is that program
  (if ($nul | list) == [$wasm]
   then "gragas names: 1 files hold a NUL byte and were not read for names" else empty end)
];
# The findings every made-up project has, each by its entity and its whole message, and once: it has no Taskfile,
# no installed build of the release and no hooks or CI line. Any other finding is red.
def expected: [
  ["Taskfile.yml", "gates.command.1 (task tiers): there is no Taskfile.yml, so there are no tiers: pre-commit, pre-push, full, release"],
  ["release " + $release, "no installed build of release " + $release + " was found, so no installed file was held to the lock"],
  ["the pre-commit hook", "the line \"gragas check\" is missing: no file it is looked for in is there"],
  ["the pre-push hook", "the line \"gragas check\" is missing: no file it is looked for in is there"],
  ["the CI line", "the line \"gragas check --fail-on upgrade-owed --fail-on installed-file-differs\" is missing: no file it is looked for in is there"]
];
# The known limit, by size alone: the merged rule file of a project with rules of its own is over the 64 KiB that
# one request to a plugin may hold. The whole row, in which the size alone is not fixed. A limit by time, and any
# other reason, is no known limit.
def limit:
  ("the entries of .gragas/presets/ast-grep/rules.yml for the target source were not held to release " + $release
    + "'s: ast-grep could not read the config: the read failed (round 0): codec encode request: "
    + "the plugin's call went over its limit of entries: ") as $head
  | "; the whole request is capped, so make the config and its files smaller, or have the plugin read fewer"
    as $tail
  | (.tool // "") == "" and ((.msg // "")
    | startswith($head) and endswith($tail)
      and (ltrimstr($head) | rtrimstr($tail)
        | test("^[0-9]+ bytes, over 65536$") and (split(" ")[0] | tonumber) > 65536));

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
    | [$a.findings[] | [.entity // "", .msg // ""]] as $found_rows
    | [$found_rows[] | select(. as $row | any(expected[]; . == $row))] as $foreseen
    | (($found_rows - $foreseen) + [$foreseen | group_by(.)[] | select(length > 1) | .[0]]) as $other
    | [$runs[0][] | select(.run | startswith("read-"))
        | (.run | capture("^read-(?<ns>[0-9]+)-[0-9a-f]{8}$") // {ns: null}).ns] as $ids
    | ([$ids[] | select(. != null) | tonumber] | sort) as $starts
    | [range($starts | length) as $i | (($starts[$i + 1] // $end) - $starts[$i]) | secs] as $gaps
    # The row comes with two followers, and is known only with both: one read where two are wanted, and the own
    # rule not listed.
    | [$counted[] | select(limit)] as $limit
    | ($project == "own" and ($limit | length) == 1 and ($starts | length) == 1
        and ([($a.own // [])[] | select(.key == "made-up-own-rule")] | length) == 0) as $known
    | (if $known then $counted - $limit else $counted end) as $nc
    | {
        known: $known,
        lines: ([
          "bound \($b | length), in the placed file \($in | length)",
          "not checked: \($nc | length) row(s)"
        ]
        + [$nc[] | "  not checked: \(.msg)"]
        + [$passed[] | "  passed: \(.msg)"]
        + [$a.findings[] | "  finding: [\(.entity // "")] \(.msg)"]
        + (if $project == "release"
           then ["check judges none of these rules one by one: they are held by the file's bytes alone"]
           else [] end)
        + (if $known
           then ["  KNOWN LIMIT, the rules are NOT held to the release one by one: \($limit[0].msg)"]
             + [$gaps[] | select(. > 15) | "  KNOWN LIMIT: over 15 s, let through under the known limit: \(.) s"]
           else [] end)
        + (if $project == "own" and $starts != [] and (($end - $starts[0]) | secs) > 30
           then ["THE AST-GREP PART TOOK MORE THAN 30 s: \(($end - $starts[0]) | secs) s"] else [] end)
        + (if $starts != []
           then ["read runs \($starts | length), longest gap \($gaps | max) s, ast-grep part \(($end - $starts[0]) | secs) s",
                 "from the last read's start to the end of check \($gaps | last) s, an upper bound"]
           else [] end)),
        red: ([
          (if ($b | length) == 0 then "no rule was counted: the rulebook binds none for this kind" else empty end),
          (if ($in | length) != ($b | length)
           then "bound but not in the placed file: \(($b - $f) | join(", "))" else empty end),
          # a rule file too large or too slow to be read entry by entry lands here: no pass, with its seconds
          (if ($nc | length) > 0
           then "\($nc | length) not-checked row(s) of ast-grep or of no tool, "
             + (if $starts == [] then "no read run was timed"
                else "ast-grep part \(($end - $starts[0]) | secs) s, the last read \($gaps | last) s" end)
           else empty end),
          (if ($other | length) > 0
           then "\($other | length) finding(s) not expected, the first: [\($other[0][0])] \($other[0][1])" else empty end),
          (if $project == "release" and ($ids | length) > 0
           then "a plugin read ran in a project with no rules of its own" else empty end),
          # the known limit has to come in a project with rules of its own: the run shows it, or the script is stale
          (if $project == "own" and ($known | not)
           then "the known limit did not come: its one row, with one read and the own rule not listed, is wanted"
           else empty end),
          (if $project == "own" and ($known | not) and ($starts | length) < 2
           then "\($starts | length) read run(s): the release's file and the merged one are each a read" else empty end),
          (if $project == "own" and ($known | not)
             and ([($a.own // [])[] | select(.key == "made-up-own-rule")] | length) == 0
           then "the project's own rule is not listed, so the merged file was not read" else empty end),
          (if $project == "own" and ($f | index("made-up-own-rule") | not)
           then "the project's own rule is not in the merged file" else empty end),
          (if ($ids | any(. == null)) then "a read run's id does not parse, so its call was not timed" else empty end),
          (range($gaps | length)
           | select($project == "own" and ($known | not) and $gaps[.] > 15)
           | "over 15 s: \($gaps[.]) s from a read's start to the next one or to the end of check, an upper bound: weigh it before calling it a fault"),
          # no case passes a read of 30 s or more, the plugin's own limit
          (range($gaps | length)
           | select($project != "release" and $gaps[.] >= 30)
           | "30 s or more: \($gaps[.]) s from a read's start to the next one or to the end of check")
        ])
      }
  end
