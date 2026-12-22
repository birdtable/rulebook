# Tiers and tests

Type: guide. Status: current. As of 2026-12-22.

This is the guide of the tests part. It sums up what the rules of this part ask of a project's tests. Each sentence carries its own word: "must" is held by a rule of that strength, "should" is the expected way, "may" is a choice, and "advice" is a suggestion no rule holds.

## Purpose

A project proves its changes by running tests. This guide covers isolation, selection by change, journeys, what makes a test count, doubles, flaky tests, generated input, budgets and runners.

## 1. Isolation

Specs must get their store from one helper that asserts isolation, so that no two tests share data. A Unix socket path in a test must be at most `testenv.SocketPathMax` bytes. A test must read the machine (processes, network, home folder, clock, `/proc`) only in a named place, and that list only shrinks.

The default tiers must never change shared machine state. A test must launch its own browser and database and never attach to the person's, and a script must not kill a process by name. A verdict must name the operating system and host it ran on, and a result from one system never satisfies a row that needs another.

Each module's suite must run with its sibling modules unresolvable, a suite that still passes with its subject deleted must fail, and a module's tests must make another module's data only through its public commands or their own fixtures. A test may build the repository and files it needs in its own temporary folder and read no ignored file, other member's output or other checkout.

## 2. Selection and records

A project whose full suite fits its push budget must run it whole and uncached at every push. Where a project turns selection on, a program must pick the tests from what changed and print what it skipped. A change the selector cannot place must select everything and say why. The selector must count every input a test has, and a test that reads files or starts programs must declare those inputs.

A run must be recorded against its tree, and no test must run twice on the same tree. A skipped, todo or zero-test run must never count as a pass, and each skipped unit must be named with its reason.

Where selection is on, the selector must be checked against an oracle that runs everything and counts misses, and a full run must back it at least every third release. A release must rerun the full gate unless a verdict for its exact tree exists.

## 3. Journeys

Every command, route or page must have a journey, and each journey must declare what it exercises, so that a change selects the journeys it touches. The built binary must run in a script-style test with its own home, temporary folder and environment, run only by the acceptance package. Each journey must state the risk a cheaper test cannot see, an owner and its place in a capped list.

A journey may follow one longest path for each scenario and leave edge cases to unit or contract tests. A screen may be held to one golden width, with properties checked at narrower widths. A program that writes its users' files may be killed at many points of a write and recovered, briefly at push and at length at release. A journey that needs a virtual machine, a container or a device may run at release or on demand, skipped with its reason where the host lacks it.

## 4. What makes a test count

Every new or changed test must pass a machine-run admission ladder at landing: it builds, passes in file order and under shuffle, fails against a break the tool chooses, stays inside its budget and passes repeated runs. A test must assert something that can fail, a loop over cases must assert it ran, and every guard must have a test that sees it refuse.

An expected value must be a literal, the specification, a recorded sample of the real server or a generator with a stated invariant, never the code under test. An assertion must not sit in a condition that can skip it. A date compared with the current time must be set relative to it.

In the default tiers a skipped, focused, disabled or commented-out test must fail the gate. In the default tiers a test whose precondition is unmet must report "not measured" and never a pass, and an opt-in tier skips with the exact command that runs it. A test name may read as a claim in plain English, and a boolean switch may be tested for the value that does not ship.

## 5. Doubles and fixtures

A store that our own services own must be tested against the real engine. Tests must not mock our own modules, and a mock library must not be a dependency. A project must keep a protected file that marks each dependency managed or unmanaged; a double of an unmanaged one must use recorded bytes and assert no calls on queries.

A fake of a store must exist only to inject a failure the real engine cannot cheaply produce, with a contract test against the real adapter. Where a test needs an external program, it must run the real program against a fake account or server, and use recorded bytes only where there is none. Fixtures must be the server's own output or be held to its type in both directions. Fixtures, documents, tests and examples must use made-up names only.

## 6. Flaky tests

A result that does not reproduce must be quarantined on first sight, ticketed and counted, with a date by which the test is fixed or deleted. A rerun may serve as a diagnostic, logged, and may be kept from closing a red.

## 7. Generated input and output

A parser of input the program did not write must have a fuzz target with its seeds checked in. Output a person reads must be held by a golden file that the gate compares without writing, and a person approves a change to it.

Pure logic with an invariant may have a property test. Long fuzz runs may be left to demand and kept from blocking a push, landing or release. A size cap may be proved by the smallest input that crosses it.

## 8. Time budgets and measures

Each tier's wall time must be recorded for each run and measured again at each release. Each tier and package must have a budget in one file, a ceiling with a measured floor, raised only with a new measurement in the same change. A release must aim at 15 minutes, and 20 minutes must be a hard timeout.

The budget may be the floor on a quiet host times 1.5. A tier that passes only because the host was busy may be treated as a finding, printed at the top of the report. A timing assertion may be kept off the blocking path on a shared host.

The share of test changes and the candidates for deletion must be reported, and coverage must be measured for each changed file at the slowest tier and never be a threshold in the inner loop.

## 9. Runners

Unit tests must run in the gate from one runner, uncached, over the whole tree, or over the changed packages where selection is on. The runner must have one shared configuration, with the race, leak and shuffle flags set once. A test must run in parallel with the others of its package by default, and one that runs alone must say why in its code. Where the runner offers both, a test should import what it uses and not turn its globals on.

Expensive setup may run once for each package, a test that waits on time may use a fake clock, and the race detector may run at push over the changed packages and those that import them.

## 10. Where the cycle is described

The moments at which tests run, and what the hook and the landing step do, may be read in the gates guide.

## Advice: the six moments

Where advice here touches something the first half requires, the first half holds.

We suggest running a gate at six moments, each with one question to answer, and placing a check at the earliest moment where it can answer inside that moment's budget. Each moment has an owner: the builder runs commit and push, the hub lands and releases, and an on-demand run is asked for.

| Moment | The question | What it can hold | A budget to aim at |
|---|---|---|---|
| Commit | Is what I staged well formed? | A format check that only reads, the generated files against their source, a secrets scan of the staged diff against a reviewed allowlist, the pins and lockfile, and the protected-path check where there are protected paths | Seconds. One measured commit took 3.0 to 3.3 seconds |
| Push | Do the changed files pass the quick check? | The quick members over the changed files, at once in a pool capped at cores divided by slots. The secret scan of the whole history runs here too. A member that needs a platform, a device or a virtual machine the host cannot be given prints SKIPPED and why; a missing pinned tool fails, and a skip is never counted as a pass | About 6 s |
| Review | Would an independent reader accept it? | A reviewer who did not write the change reads the diff and breaks each new guard by hand; a second round of the same kind asks for the fix to the kind | One round, two at most. It helps to count the rounds |
| Landing | Does the merged candidate pass, once? | The slow checks (build, tests, lint, the vulnerability and licence scan) on the merged tree of a train of approved, disjoint changes, keyed to the candidate tree, with the base's code judging the head | One proof per train |
| Release | Does it prove a release? | The push and landing members plus what only a release proves, on a fresh clone of the tag, with a secrets scan of all history | Push and landing plus about 30 seconds |
| On demand | What do the deep runs find? | The long fuzz run, the heavy race run, and timing specs on a shared host, named in the members file and logged, with a red opening an issue the same day | Minutes. It blocks nothing |

A check too slow for its moment works best moved to a later moment, not to a timer and not out of the gate. A budget is a target until the floor is measured on a quiet host.

## Advice: why fuzz and the heavy race run wait for demand

In one measured release tier, run member after member, the whole took 27 minutes 47 seconds. The long fuzz run was 14 minutes 38 seconds of it and had found two bugs in 260 commits, both while a parser was new. The heavy race run took 6 minutes 38 seconds and had found none. The longest runs, at a moment that cannot wait, found the least. The seeds checked in for each fuzz target still run in every tier as ordinary tests, and a change that adds a parser is a good time to ask for one long run.

The race detector on the light packages cost 17 seconds of wall time. We suggest keeping it at push where it fits the push budget and otherwise at landing, rather than turning it off.

## Advice: practices and when each applies

| Practice | Apply it when | Where it runs |
|---|---|---|
| Fuzz | The program reads input it did not write | Seeds in every tier, the long run on demand |
| Race detector | The program has goroutines or threads | Light packages at push where they fit its budget, else at landing; the heavy run on demand |
| Crash injection | The program writes a user's files | A short run at push or landing, the long run at release |
| Narrow widths | The program draws a screen | One golden width read by a person, properties at the narrow widths |

Test selection, a split by language and a lighter builder hook are ideas no rule asks for.

## Advice: the numbers behind the practices

| Measure | Value | Why it matters |
|---|---|---|
| CPUs a serial push kept busy | 1.7 of 15 | The tier was about 89 percent idle, so the fix is structure, not a bigger machine |
| Push with serial members | 4 minutes 5 seconds to 4 minutes 20 seconds | Above its 180 second budget in every measured run, and excused each time because the host was busy |
| Release run member after member | 27 minutes 47 seconds | Fuzz and the heavy race run were most of it |
| Fuzz history | 2 bugs in 260 commits, both in a new parser | Why the long run waits for demand |
| Race detector, light packages | 17 seconds of wall time | Cheap enough to keep |
| Setup repeated in one test | 38 to 47 seconds of every push | One test built a program and ran a script four times to prove what one build could show |
| Tool install and second check on every push | 5 to 13 seconds | Why a changed pin is the better trigger |

All of these are from a busy host. A quiet host is faster, and we suggest setting a budget from a quiet run.

## Advice: how a stack adds lines

A stack is a language, a framework or a property of the program: Go, TypeScript, a React app, stories or design tokens, browser end-to-end tests, a service with containers, Python, a theme, static pages or a docs-only repository, a screen or terminal interface, a program that writes a user's files, one that reads untrusted input, one that ships a binary, and journeys that need a real machine. A project takes every stack whose condition holds: a command line program in Go with a terminal screen takes the Go lines and the screen lines.

A stack adds members to the moments above; we suggest it adds no moment and moves no core check. It helps when each line names its moment, the tools it pins and what a reviewer reads for it, takes its workers and cache from the pool, and prints SKIPPED with the cause where the host cannot be given the platform, device or virtual machine it needs. A missing pinned tool fails it, and a skip is never counted as a pass.

## Advice: mistakes by cost

What cost time or let a red through, ranked by the largest measured figure in each row's own unit: time lost first, blocks second, counts last. Every number is from a loaded host.

| # | What was done | What it cost |
|---|---|---|
| 1 | Waited for heavy slots, first come first served, with the wait logged only at its start | at least 2,846 agent-minutes in two days, a floor |
| 2 | Ran the full tier as the hand-in, bare, one per change | 198 full gates, 25.3 slot-hours, in one day |
| 3 | Re-proved every waiting green each time the main branch moved | 44 land commands for 8 landings; 470 land-wall minutes landed nothing |
| 4 | Ran light commands and experiments in heavy slots | 360 slot-minutes of experiments; 3.9 slot-hours of light calls |
| 5 | Waited for someone to name a main after a red post-land proof | 333 agent-minutes, six engineers |
| 6 | Asserted wall time on a shared host | 11 of 44 land logs red in a day; about 120 slot-minutes |
| 7 | Kept fuzz and the heavy race run in the release tier | release 27 minutes 47 seconds for 2 bugs in 260 commits |
| 8 | Raced the whole tree at release, the tree-reading package 48 percent of it | release 13 minutes 3 seconds, race job 11 minutes 46 seconds |
| 9 | Pushed through a serial gate with one cold, single-threaded lint member | push 607 seconds, lint 394 of it (8.8 seconds warm and threaded) |
| 10 | Put a quadratic shell substitution in a hook | 374 seconds of a 391 second push; 210 seconds of every commit |
| 11 | Ran the gate's members one after another | push 4 minutes 5 seconds to 4 minutes 20 seconds, 1.7 of 15 CPUs busy |
| 12 | Ran the gate's self-tests on every push, one sweep running each gate twice | 126 of 189 seconds in one service; 221 of 254 seconds in another |
| 13 | Ran a serial check with two test batches | push 164 seconds; 135 seconds of tests where one batch takes 51 |
| 14 | Ran a hosted backstop after every landing on a loaded host | 633 seconds median, 22 minutes at peak, holding a slot |
| 15 | Published a design system with no test script | 4 days 20 hours with 20 spec files unrun; two versions shipped |
| 16 | Let an inconclusive budget reading lock landing | landing locked 8 hours 2 minutes |
| 17 | Changed a shared pool's isolation without a whole-suite proof | four specs red only there; 4 hours 23 minutes; two refs held |
| 18 | Let workflows trigger themselves | 5,000 hosted minutes gone in about 5 days; 18 workflows lost |
| 19 | Let a fresh clone depend on a step the setup did not run | a fresh clone red or refused |
| 20 | Built the same setup four times in one test | 38 to 47 seconds of every push |
| 21 | Wrote tests serial by default | 152 serial tests, 136 seconds; 0 parallel tests in four projects |
| 22 | Let tests wait out real time | waits of 16.6, 12.1, 7.1, 5.1 and 5 seconds; 3 second backoffs; fixed browser budgets |
| 23 | Let the loaded-host clause excuse every run | a 180 second budget broken in every run, unseen |
| 24 | Let the tag push from a hosted workflow re-run the local hook | 403 seconds over four publishes |
| 25 | Released a library with no owner on the consumer side | 2 hours 45 minutes, 5 hours 30 minutes, and once over 5 days to reach its consumer |
| 26 | Ran lint with its single-runner lock | seven refused pushes across four projects in one week, each a full rerun |
| 27 | Reinstalled tools on every push, or never checked the pin | 5 to 13 seconds; 6 to 8 seconds; installs of 180, 123 and 106 seconds; 170 false lint errors |
| 28 | Ran uncapped test workers beside other gates | red with every test passing; worker timeouts 1, 6, 12 |
| 29 | Ran browser gates in a no-network sandbox | 49 of 49 blocks failed with a network error |
| 30 | Scheduled a race run nobody watched | main red on race, unknown |
| 31 | Checked a protected path at push, not commit | at least 5 refs red, 17.7 minutes per round |
| 32 | Hand-edited a derived file in a repository with no hook | main red for about a day |
| 33 | Proved each landing alone, and the verdict commit too | 44 checks for 13 landings, 9 proofs thrown away |
| 34 | Fixed one instance per review round | five rounds on one class; seven contrast tickets in 8 days |
| 35 | Started a container per spec file inside a fixed 10 second bind budget | 19 seconds against 7 for four files; three tier failures on the timeout |
| 36 | Reported green with no counts | 18 plays unrun; 13 of 14 mutation runs tested nothing; 11 instruments never red |
| 37 | Kept goldens at three widths | stale 60 and 40 column goldens on the main branch |
| 38 | Wrote times into docs by hand | 17 seconds said, 26 to 30 measured; about 30 said, 73 to 111 measured |
| 39 | Put a token expression in a brief | at least 10 installs by that form, one print into a transcript |
| 40 | Pushed past the hook | 9 hours 15 minutes from the event to the deny; one push in a history |

## Advice: starting a new project

1. Pin a shared tier runner and write the members file, each member with its tier, kind, cost, weight, platform and network need. A repository with nothing to run can say so.
2. Add the stack lines whose condition holds, and no others.
3. Let the documented setup install the hook and run every generator the type check needs, with a hook that does nothing but call the runner.
4. Write tests parallel from the first one, with fixtures they own, setup built once per package and fake clocks for time.
5. Put the tools behind pins and one check.
6. Let members run at the same time, with `after` where one reads what another writes.
7. Run the tier on a fresh clone and see it pass with its counts printed.
8. Measure the push on a quiet host, write the floor, and set each budget at a stated margin over it, for example 1.5 times.
9. Name every run outside the cycle, log it, and open an issue on any red.
10. Where a check meets existing breakage, freeze a reviewed baseline with an owner, and shrink it.
11. Add the optional practices as the program grows into them.

## Advice: words used here

- **Moment:** one of the six points of the cycle, each with one question and one budget.
- **Train:** several approved, disjoint changes landed together and proved once on their merged tree.
- **Slot:** a share of a shared host that a heavy run takes before it starts.
- **Tier:** a named set of checks run at one moment, with a time budget.
- **Member:** one check or run of the gate that a tier lists.
- **Floor:** the best time measured for a tier on a quiet host, with the date, machine and load beside it.
- **Margin:** the most a budget may exceed the floor, as a multiple of it.
- **Seed:** an input checked in for a fuzz target; it runs as an ordinary test.
- **Crash injection:** killing a program at chosen points of a write, then checking that recovery leaves the old file or the new one.
- **Selection:** choosing the tests to run from what changed, instead of the whole suite.
