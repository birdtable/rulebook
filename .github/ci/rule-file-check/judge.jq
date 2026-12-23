# What one `gragas check --json` of a made-up project says of ast-grep, as {lines, red, known}: lines are
# printed, any red ends the run red, and known marks an answer that is no red and still does not hold the
# project's rules. Run with -n and:
#   --slurpfile answer  the check over the project with the placed folder named
#   --slurpfile runs    the journal runs that the check added
#   --rawfile bound     the entries the rulebook binds for the kind, one on a line
#   --rawfile placed    the ids in the placed rules.yml, one on a line
#   --rawfile nul       the project's tracked files that hold a NUL byte, one on a line
#   --arg wasm          the path of the installed plugin's program in the project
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
# The known limit: a project with rules of its own has a rule file too large to be read entry by entry. It has
# two texts, each a whole row: the request is over its size, in which the two numbers alone are not fixed, or the
# plan over the release's file ran out of time.
def unread:
  "the entries of .gragas/presets/ast-grep/rules.yml for the target source were not held to release " + $release
    + "'s: ast-grep could not read the config: the read failed (round 0): ";
def limit_time:
  (.tool // "") == "" and .msg == (unread + "the plugin's call went over its limit of time; the machine may be busy, so run it again; if it ends the same way each time, the plugin is at fault");
def limit_size:
  (unread + "codec encode request: the plugin's call went over its limit of entries: ") as $head
  | "; the whole request is capped, so make the config and its files smaller, or have the plugin read fewer"
    as $tail
  # the size and the cap are free, and the size is over the cap
  | (.tool // "") == "" and ((.msg // "")
    | startswith($head) and endswith($tail)
      and (ltrimstr($head) | rtrimstr($tail)
        | test("^[0-9]+ bytes, over [0-9]+$")
          and ([splits(" bytes, over ") | tonumber] | .[0] > .[1])));
def limit: limit_size or limit_time;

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
    | [$a.findings[] | [.entity // "", .msg // ""]] as $found_rows
    | [$found_rows[] | select(. as $row | any(expected[]; . == $row))] as $foreseen
    | (($found_rows - $foreseen) + [$foreseen | group_by(.)[] | select(length > 1) | .[0]]) as $other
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
        + [$a.findings[] | "  finding: [\(.entity // "")] \(.msg)"]
        + (if $project == "release"
           then ["check judges none of these rules one by one: they are held by the file's bytes alone"]
           else [$limit[] | "  KNOWN LIMIT, the rules are NOT held to the release one by one, "
                  + (if limit_time then "the read ran out of time" else "the request is over its size" end) + ": \(.msg)"] end)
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
          (if ($nc | length) > 0 then "\($nc | length) not-checked row(s) of ast-grep or of no tool" else empty end),
          (if ($other | length) > 0
           then "\($other | length) finding(s) not expected, the first: [\($other[0][0])] \($other[0][1])" else empty end),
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
          # under the known limit the last read is the refused one, whose gap is not held to 15 s; where the limit
          # was the time, it ran until that limit, and the line printed says so
          (range($gaps | length)
           | select($project == "own" and $gaps[.] > 15 and (($known and . == ($gaps | length) - 1) | not))
           | "over 15 s: \($gaps[.]) s from a read's start to the next one or to the end of check, an upper bound: weigh it before calling it a fault")
        ])
      }
  end
