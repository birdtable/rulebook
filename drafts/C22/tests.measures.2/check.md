# tests.measures.2

## Built in
No. Vitest has per-test timeouts only.

2 parts, so 2 bindings, each with its own entry and pair (pairs/<n> here is pairs/tests.measures.2/<n>).

## 1. budget-raise
Job: Compare the budget file with --before. Fail a limit or cpu_limit that rose while floor and floor_by stayed.
Reads: gate/budgets.json in --before and in --after. Takes two folders, --before and --after, and runs no git; the runner fills --before from the merge base.
Message: `<id>: limit rose from <a> to <b> with no new floor: measure again and record it`
Bad pair: limit up (still inside the margin), floor as before (a change: before and after).
Misses: A floor written without being measured; cpu_limit is not held to a margin, since floor is wall time.

## 2. budget-margin
Job: Fail a limit above its floor times the margin the run is given. A floor of 'unmeasured' is not judged.
Reads: gate/budgets.json and the margin.
Message: `<id>: limit <c> is above floor <f> times <margin>: lower it or measure a new floor`
Bad pair: limit far above the floor (one tree).
Misses: A margin raised to make room.

## Notes
The fields are those of gragas's gate/budgets.yaml (id, kind, unit, limit, cpu_limit, floor, floor_by, exit), read as JSON, so that file is not read as it stands. It has no margin field (gragas states the margin of half again in comments), so the margin is given to the check, as the date is: 1.5 in the pairs. A budget passed, or time rising tree after tree, needs run history: not drafted.
