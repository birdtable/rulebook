# The merge layer, the queue layer and the tiers

Type: guide. Status: current. As of 2026-12-22.

This is the guide of the gates part. It sums up what the rules of this part ask of a gate. Each sentence and table row carries its own word: "must" is held by a rule of that strength, "should" is the expected way, "may" is a choice, and "advice" is a suggestion no rule holds.

## Purpose

A gate is the set of checks a change passes before it reaches main. This guide covers the one command and its moments, hooks, landing, proof that a check works, debt and exceptions, shared and protected gates, and the runner's behaviour.

## 1. One gate command

Every gate run must go through one shared gate command, from the hooks and from the landing job. The rules must be enforced with no helper tool installed. Every rule must name one home tier and its time budget, and a check that cannot meet the budget must move to a later tier and never to a timer. Tiers should have written budgets in one place, as targets the runner prints wall time against.

Where a project turns selection on, a planner must choose what a tier runs from declared scope rules, and it must fall back to a full run, saying why, on a path or range it cannot place. The template gate script must arm the hooks first, then run every member without stopping at the first red, and print the cheapest failure first. The release workflow's test jobs must carry a timeout.

## 2. The moments

| Moment | What happens | Strength |
|---|---|---|
| Commit | Check-only members run in seconds | may |
| Push | The hook is installed and runs a quick check of the changed files | must |
| Push | The hook fails closed on a range it cannot resolve | must |
| Push | The quick check's wall time is measured against a budget of about 6 s | must |
| Push | The hook calls the runner and holds no logic of its own | may |
| Review | An independent reader is asked whether the change is acceptable | may |
| Land | Main moves only by a reviewed change whose merged tree passed the checks | must |
| Land | A check too slow for the hook runs once per landing, on the head being landed | must |
| Release | A red release tier in the fresh checkout refuses the tag | must |
| On demand | A deep run is named in the members file, logged, and watched | may |

Each moment may have one owner, who runs that moment's tier and no later one.

## 3. Hooks

The hooks must be installed, executable and armed at the first gate run, so that a clone cannot stay unarmed unnoticed. The bypass flags must be refused, and a hook must not be skipped.

## 4. Landing

Where a project lands trains, a train must be gated once on its merged tree before any of its changes lands, and a change landed alone must pass the same gate. Where a lander runs, its record must carry the plan with a hash that the lander recomputes. The landing tier must run the tests the change can reach and every whole-program check, with a full run as backstop and each skip proved. A red release range must be bisected and the miss made a permanent test.

Approved, disjoint changes may land as one train. The landing judge may be built from the main branch. A hand-off between agents may carry a notice to the one that waits.

## 5. Proof that a check works

Every check must have a planted violation that turns it red, a clean control and a refusal case, run at least once per tier. A rule that can fail in two directions must be proved by a pair run. A gate must fail closed on a missing tool, a missing or empty input (unless the check declares that 0 inputs is valid) or a pending marker, and have no flag that softens a finding. It must prove it ran its full list and print each check as pass, fail or not applicable with the input count. A configured behaviour must be checked by booting the thing and reading what it emitted. The foundation's own scripts must be linted and tested at push.

A blocking check should have a measured false-positive rate under 10 percent. Every gate on main may be kept green, so that a red means something. A green report may give each member's count and the change against the merge base.

## 6. Debt and exceptions

Debt must be a list that only shrinks. Every baseline must be counted against the merge base and have an owner, a ticket and a stage by which it is zero. A commit that moves or renames files should carry no logic edit.

Every lint disable must name its rule and give a reason, an unused one must be reported as an error, and a block disable must be re-enabled in the same file. Every exception must have a recorded exit with a reason, an owner and an expiry, and an expired one fails the gate.

## 7. Shared and protected gates

Gates must be generic and shared by version, and a project adds only its own rules. A check that exists must be in the gate or be deleted. A migration must be swept by a deadline. A check replaced by a standard tool must keep a parity table and fire the old plants first. Generated code must not be edited by hand, and a project's gate must reach the code it judges only through a declared export or the built binary.

An agent must not be able to widen a rule, baseline, threshold or protected list in the change it is judged on. A standard must count as active only while it links the check that enforces it, and rule ids and citations must resolve. A gate must refuse a YAML file with a duplicate key. A metric that cannot be measured must print null with its reason. A process measure with no honest limit should open a decision rather than fail the build.

## 8. The runner

Members of a tier may run at the same time, with a member waiting only for one it declares it needs. Tools may be installed only when a pin changes and checked once per run, and a browser or container image may be treated as a tool pinned by version or digest. After the documented setup, every member may be expected to pass on a fresh clone. A check may be kept from writing the tree it reads. Heavy runs may take a slot while light commands run bare, the report may show how busy it kept the CPUs, and wall time may leave out the wait for a slot.

## Advice: what the file layout does not fix

Where advice here touches something the first half requires, the first half holds.

After the architecture guide’s layout, two changes that touch disjoint files rebase without a conflict and keep their verdicts. But a rebase is a new tree, and a new tree is a new proof: the stamp a passing tier writes is keyed to the tree’s id, and a landing step that wants the head rebased on the base moves the base under everything queued. With about a hundred landings in three days and a proof of two to three minutes each, the proofs alone set the floor of the queue. The merge layer decides who resolves a conflict that is left. The queue layer decides how many proofs a stream of changes costs.

## Advice: who resolves a conflict in a generated file

The answer we suggest is the landing step, by regenerating, and not git, a driver or a builder. Four mechanisms were weighed and three refused.

- **A merge driver in the builders’ clones: no.** A custom driver is defined in the clone’s own configuration, never in the repository (git-gitattributes: the definition is done in `.git/config`, not in the attributes file). It would have to be installed in every builder’s clone, and a builder’s clone is exactly where the gate’s trust model puts no trust. A driver that runs the generators from the head’s own tree is a change judging itself.
- **The union merge: no.** It keeps both sides’ added lines "in random order and the user should verify the result" (git-gitattributes). Nothing a check reads can be union-merged: a registry in YAML, a sorted list a parser checks, a source file. The one safe use is an append-only log, and a repository that has followed the architecture guide has none it wants.
- **Recorded resolutions: no.** `rerere` records a clone’s own hand resolutions and replays them (git-rerere). It helps a person who resolves the same conflict twice; it does nothing across clones, and it would silently replay the resolution of a hand-written file.
- **The attribute that marks a file generated: yes, for what it does.** The attribute hides the file’s diff by default on the hosting site so reviewers read the source (github-linguist-generated). It changes nothing about merging. Extend it to every generated output. Note that the attributes file is itself read by the archive the landing check is built from, so a change to it is a change to the judge and needs a verdict.

## Advice: regenerating at landing and its four safety properties

When a candidate conflicts only in files a generator owns, the landing step takes the base side, runs the generators, commits the result as its own commit, and proves the result. That is safe because of four properties, and we suggest that a landing step that lacks one refuse to regenerate.

1. **The owned-paths list comes from the base’s generators, not the head’s.** A command of the generators prints the paths they write, and the landing step builds that command from the base revision, as it already builds the judge. The head cannot add a path to the list that judges it.
2. **Regenerate only when every conflicting path is owned, and a regenerate changes no hand-written file.** One hand-written path in the conflict set returns the whole candidate to its builder with the paths named. Beyond the conflict set: if running the generators on the merged tree would alter any path they do not own, the landing fails. A generator that rewrites a hand file is a bug in the generator, and the change that introduced it is what returns.
3. **The regenerated tree is a new tree and gets the full proof.** The stamp is keyed to the tree id, so nothing is served from either side’s stamp: the generated-file check and the whole tier run on the merged, regenerated tree. That is what makes "take either side, then regenerate" safe: the side taken does not matter, because the generators overwrite it, and the proof decides.
4. **A protected generated path keeps its verdict, and landing writes none.** A generated file can also be protected, such as the landing check’s own closure list. If the regenerated bytes are not covered by a verdict the base already holds, the landing fails with the path and the digest, and whoever dispatches the work asks for the verdict.

Where the landing step does not do this itself, the same procedure by hand has a person or a merge agent as the driver. Either way, record in the note of the train that the resolution was generated-only, so a reader can tell a regenerated landing from a hand-resolved one.

## Advice: the queue layer

**Batching is the first tool and is cheap.** One train of N changes is one proof for N. Trains of two or three changes land five changes on two proofs. Cap a train at the budget of the tier: a candidate that would push the tier past its budget is split. Batching also tells you who to blame: a train that fails is bisected, as tide and bors do (tide-batches, bors-ng-batches).

**Speculative trains, "prove ahead", pay only with a spare runner.** Zuul tests change N on top of changes 1 to N-1 "with the assumption they pass" and, when one fails, tests the rest again without it (zuul-gating). GitHub’s merge queue builds queue branches that include the changes ahead and recreates them when one fails (github-merge-queue). Mergify runs up to a set number of parallel batches (mergify-parallel-checks). All three buy wall time by spending a runner. The cheap form is: while train n is in its landing check and push, build train n+1’s candidate on train n’s expected tree and start its proof; if train n fails, discard the proof and rebuild n+1 on the base. In steady state that saves one proof per train and costs one wasted proof per failed train.

**When each pays.**

- Batch from the start. It needs no spare runner.
- Prove ahead only when the queue regularly holds two or more trains, a second runner is idle, and fewer than about one train in ten fails. If most failures are conflicts and verdict misses, fix those first: the file layout and the regenerate remove them, and speculation on a queue that fails one in five is a coin toss.

**What not to do.**

- We suggest not keying the stamp to anything looser than the tree id to make a rebased proof reusable. A stamp is a claim, not a proof, and a stamp that survives a rebase is a stamp over a tree nobody ran.
- We suggest not accepting a merge commit at landing to avoid the rebase. The check that the head is rebased on the base is what lets the base’s list judge the head’s diff.

## Advice: what these layers cost

- **A generated-only resolution hides a bad merge until the proof.** Two changes that each add a generated row by hand, against the rule, are "resolved" by the generators discarding both. That is acceptable: the generated-file check fails if their source is missing, and nobody edits the output.
- **A landing step that regenerates is a writer of files.** It already writes generated outputs; the lock file of issued ids is one more if rule ids are assigned at landing. A provisional id is best refused on the main branch, or a half-assigned rule could land.
- **Prove-ahead needs a dispatcher that tracks two candidates**, and wastes a proof per failed train. Its gain is one proof per train, and with the file work done it is the only lever left.
- **The attribute that marks generated files hides diffs.** Reviewers read the source, not the output, so the source is best kept where the change is visible.

## Advice: landing a train, in short

We suggest these steps.

1. Gather the approved changes whose files are disjoint or whose conflicts are all generated. Cap at the tier’s budget.
2. Rebase the train once on the base. If the only conflicts are in generated files, regenerate; if any hand-written path conflicts, return that change to its builder.
3. Run the generated-file check and the tier once on the resulting tree. Nothing is served from a stamp of either side.
4. Check that every protected path in the result has a verdict the base already holds. A missing verdict fails the landing with the digest; landing does not write one.
5. Land, and note in the train’s record whether the resolution was generated-only.

## Advice: what a runner and a new project's gate can look like

The report is easiest to read when members that ran at the same time are printed as a serial run would print them, cheapest first, with the wait for a slot and the time the slot was held on their own lines. It helps to queue landings ahead of other heavy runs, and to run no later moment's tier as a hand-in. A stack's members work best as rows of the same members file as the rest, with the same fields: tier, kind, cost, weight, platform, network need and any member they run after. A stack member can declare that it needs a platform, a device or a virtual machine and print SKIPPED where the host cannot be given it, with a red skip at landing and release unless a dated exemption names the machine. A missing pinned tool, browser or runtime fails, and a skip is never counted as a pass. We suggest one test execution strategy for every project, with any difference a recorded exemption with an expiry, and a tier runner that is shared code, so that a change to the runner is made once.

For a new project we suggest these steps:

1. Pin the shared runner and write the members file.
2. Install the hooks: pre-commit runs the check-only members, pre-push calls the runner for the push tier, and every bypass is refused.
3. Put every tool, browser and image behind a pin and one check.
4. Run the push tier on a fresh clone and read its counts.
5. Measure the floor on a quiet host and set the budgets at a stated margin over it.
6. Where there are protected paths, build the judge from the base and name the verdict's home.
7. Land trains, proved once, keyed to the candidate tree, one push each.
8. Name every on-demand run in the members file, with where its log goes.
9. Where a check meets existing breakage, register a shrink-only baseline with an owner.

## Advice: words used here

- **Base, head:** the main branch at landing, and the change being landed.
- **Moment:** one of the six points of the cycle (commit, push, review, land, release, on demand), each with one question and one budget.
- **Slot:** a share of a shared host that a heavy run takes before it starts; the pool's capacity is the cores divided by the slots.
- **Stamp:** a record that a tier passed on one exact tree, keyed to the tree’s id; it is a claim to skip a repeat run, not a proof for any other tree.
- **Tier:** a named set of checks run at one point (for example before a push), with a time budget.
- **Proof:** the full run of the checks on the exact tree that will land.
- **Train:** several approved changes landed together, proved once.
- **Verdict:** a record, kept in the repository, that an independent reviewer read a protected file at one exact content and accepted it.
- **Protected path:** a file or folder, or a pattern with one star segment, whose change needs a verdict because it can weaken a check.
- **Landing step, landing check:** the trusted code that moves a reviewed change onto the main branch, built from the base and run on the head.
- **Judge, judge file, closure list:** the judge is the trusted program, built from the base, that decides whether a change may land. A judge file is a file it is built from, and the closure list names them; a change to one is protected like a golden.
- **Generator-owned path:** a file a generator in the repository’s own tools writes and the generated-file check holds.
- **Merge driver, union merge, rerere:** git’s ways of resolving a content conflict by program: a configured command, keeping both sides, and replaying a recorded resolution.
