# Shared files in a repository built by parallel agents

Type: guide. Status: current. As of 2026-12-22.

This is the guide of the architecture part. It sums up what the rules of this part ask of a code base that several builders change at once. Each sentence carries its own word: "must" is held by a rule of that strength, "should" is the expected way, "may" is a choice, and "advice" is a suggestion no rule holds.

## Purpose

Code that many hands change stays workable when its parts are separate and shared code has one owner. This guide covers layers, ports, platforms, shared code, structure, measures and files that many changes edit.

## 1. Layers

Imports must run one way through named layers, held by a lint rule or a repository test and never by convention. Every source file must belong to exactly one declared layer, and a file in none fails. A module must be reached from outside only through its one public entry. Tests and stories must obey the same import rules as code, and production code must not import a test file or fixture. Where a design says a part must stay separable, a binary with only that part must be built in every gate run.

## 2. Ports and adapters

Core code must reach every connection in or out of the program through an interface the core declares and an adapter implements. A provider's name and words must not appear in the core or command layer. Every external module and program must be reached from exactly one adapter package in each binary. A new library must enter only as an adapter on an existing port, and a new port must be written into the target architecture document before its code. A named port must be declared before its first adapter, in an interfaces-only package.

Domain modules must import one another only through an interface the calling domain declares. A shape that crosses a language or program boundary must have one source and a contract listing the fields the consumer reads. Wiring must be done by hand in a thin entry point, with no injection framework. Package-level state must exist only as a registry, the machine or the default paths, written once by the entry point before any read or goroutine, and any other mutable package variable is a finding. A plug-in registry must be the one place an implementation meets the core. An app shell must have one composition file and no module logic. With more than one client, every write must go through one executor and one write port. Data from a less-trusted peer must reach a decision only through fields declared decidable.

Decision logic may be a pure function from values to a decision, with the shell doing the reading. An adapter may read another program's machine format and leave text meant for people alone.

## 3. Platforms

The core must compile for every supported operating system and hold no platform path or tool name. It must not learn the platform from a port. A product must name no operating system, and what differs between systems must sit in a platform library behind one exported API. A port package must declare which ports every platform fills, and ship one in-memory fake that fills them all. A consumer must decide what to draw or run from the capabilities the server publishes, never from a platform name.

## 4. Shared code

Shared code must live in a small, named set of shared modules with one owner lane. A shared package must hold mechanism and not product knowledge. A step copied into a second repository must move to the shared module, and the count of copies only falls. A shared rule or look must change once, in its package, and reach projects by a version bump. Each port and shared package must list its public surface in a generated file with a stability mark for every export.

A new shared part must have two live consumers, one concern, a named owner and a line in the listing before it enters. A shared source must have a named owner, one home, a version and a place to ask. A piece may move up one step at a time, from a page to a shared folder and then to a package.

## 5. Structure

A project must declare its kind and its one framework and use the listed stack. Things that change together must live together in the layout of that kind. A package must be a unit of meaning, with no catch-all name. A refactor of a path in live use must start only after a contract test of what its consumers read has merged. A template for each kind must record its version, and a deleted synced file must fail the check. A new module or repository may name the driver that a folder cannot meet.

## 6. Measures

Coupling of changes across a boundary should be measured for each ticket. A package should be judged by its exported surface and not its size. A shared abstraction should be watched after it enters. The repositories released together, and how far each consumer lags, may be reported.

## 7. Files that many changes edit

It is advice to count how often each file is touched for each landing, and to fix the file that most changes edit. It is advice to make a list that grows with each feature a folder of one file for each entry, joined by a generator. It is advice to keep hand-written files free of shared counters and digests of current state.

## Advice: what to measure first

Where advice here touches something the first half requires, the first half holds.

A file that every feature edits is a lock on the queue. Count commits that touch the file per landing: anything over about one in four landings is a lock. In one three-day sample, 69 of 143 commits touched one of nine hot files and 61 touched a generated file, and the commits that were only reviewers' verdict records were a third of the total. Two mechanics multiply every such count: a proof of a change (a full run of the checks) is keyed to the exact tree it ran on, so any rebase, with or without a conflict, is a new tree and a new proof; and a landing step that wants the head rebased on the base moves the base under everything queued. The file layout below cuts the conflicts and the re-reviews. Only the queue layer cuts the re-proofs. We suggest fixing the file rather than the process around it.

## Advice: eleven principles

1. **A file every feature edits is a lock on the queue.** Measure it (see "what to measure first") and fix the file.
2. **It helps to give each file one owner, with a folder of entries instead of a list.** We suggest that a list that grows by one row per feature become one file per entry, joined by a generator or read as a folder. Towncrier's news fragments (towncrier-fragments), changesets' per-change files (changesets-fragments), Go's per-proposal files (go-api-next, go-doc-next), Bazel's build file per package (bazel-build-files) and Kubernetes' owners file per directory (kubernetes-owners) are the same move.
3. **It helps to keep a fact about a thing with the thing.** We suggest keeping what a package holds in its doc comment, the reason it imports what it imports beside the package, and a stability mark beside the export, and rendering the central table from them.
4. **It helps to commit generated outputs and to resolve a conflict in one by a fixed step, not by judgement.** The step is "run the generator on the merged tree and take the result". Kubernetes commits generated files and holds them with a verification script (kubernetes-verify-codegen); Gazelle holds build files by failing when they are stale (bazel-gazelle). Where there is no hosted CI, the land check and the tests read the outputs from the tree, so they stay committed.
5. **It helps to have no shared counters.** "The next free number" is a lock as surely as a shared line: two branches both take it.
6. **We suggest no digest chains in authored files.** A chain whose newest line is held equal to the digest of the current state makes every parallel change wrong after a rebase.
7. **We suggest that a fingerprint cover the fact that was answered, not the bytes of the file that holds it.**
8. **It helps to write lists git can merge: one entry per line, sorted, with a blank line between unrelated lists.** Two insertions at different points of a sorted list merge cleanly; two insertions into one flow list `[a, b, c]` on a single line do not. This is the form for lists that stay lists, not a substitute for a folder of entries.
9. **Protection follows the entry.** A protected folder named by pattern means a reviewer's verdict covers one entry file’s bytes, and a rebase that leaves them identical keeps the verdict.
10. **Merge mechanics are the last resort, and only inside the trusted step.** We suggest no union merge on anything a check reads, no merge driver in a builder’s clone and no recorded-resolution replay. That leaves one place where a machine resolves a conflict, the landing step, which runs the base’s code and proves the result again (the gates guide, "who resolves a conflict in a generated file").
11. **Batch what is proved anyway, and prove ahead only with a spare runner.** A train of N changes is one proof for N. Speculation buys wall time only when a second runner is idle (the gates guide, "the queue layer").

## Advice: a taxonomy of shared files

| Category | Examples | The pattern that removes the conflict | Held by |
|---|---|---|---|
| **A. Generated outputs** | the layer document, the import rows of the linter config, a surface listing, a command document, a rulebook’s generated JSON and READMEs, a judge file | Stay committed. Mark them generated so a reviewer reads the source (the attribute only hides the diff on a hosting site and changes nothing about merging, github-linguist-generated). A conflict confined to them is regenerated by the landing step. A generated path that is also protected keeps needing a verdict on the regenerated bytes | the generated-file check; the landing step; the gate check for protected ones |
| **B. Registries, one row per feature** | a layer table’s package lists, a gate’s member list, an answers file, an exemptions list, a list of items decided and not built | We suggest folder patterns first, so most additions are no row at all, then a file per entry where the file is hot, and a sorted one-entry-per-line list where it is not | the joining generator; a schema per entry; the layer tests |
| **C. Facts about a thing kept centrally** | a prose column in a layer table, fan-out answers, stability marks, usage text per command in one switch file | It helps to move the fact next to the thing: the package doc comment, a file in the package’s folder, a per-package marks file, a usage constant in the command’s own file | the renderer reads the tree; the generated-file check |
| **D. Config with a generated part** | a lint config that is mostly generated with hand parts above and below; a build file whose generate and check recipes everyone edits | Make the file wholly generated from a hand template plus the data, or split the hand part into its own file the generator includes. A tool that reads one config file and has no include or extends (golangci-lint-config-file) forces the split to be done by generation | the generated-file check; a test that no exclusion is added outside the list |
| **E. Prose indexes and tables kept by hand** | the decisions index, a table of packages still to build in an architecture document, an agent instruction file’s table of documents, a list of rules the project does not meet | Generated from front matter or from the data they index. The prose around the table stays hand-written and cold | the generated-file check; the docs test |
| **F. Digest chains and ledgers** | a surface file whose newest line is held equal to the listing’s digest; shrink-only counts | We suggest dropping the chain: the digest can live in the generated listing, with a note per change for the reason. Counts that are ratchets by design stay, because the conflict is the point | the surface check; the gate check |
| **G. Single shared lines** | one line listing every phony target; a flow list `may: [a, b, c]` | It helps to have one entry per line, sorted, or one declaration beside each target | a test that a target is phony exactly once; the layer table’s parser |
| **H. Sequential ids** | decision numbers, rule ids, a lock file of issued ids | A slug or a content-derived id where the id has no public grammar; an id assigned by the landing step where it does (see "shared counters"). A number the host allocates, such as a pull request’s, is already safe | the rulebook check at landing; the docs test |
| **I. Wiring and join files** | the entry point that fills the ports; the root that joins commands | One owner by design. Keep hand-written where the set is small and nearly fixed; generate where it grows per feature. Move per-item text into the item’s own file | the compiler; the generated-file check for generated joins |

## Advice: the principles applied to hot files

**A config that is mostly generated.** What follows for each file is what we suggest. When 87% of a file is a generated block and the rest is hand-written, every conflict is in the "mixed" file, and a rule that says "regenerate and take the result" cannot be applied to a file with hand hunks in it. Make the file wholly generated: a hand template for the shared part, a hand file for the project’s overrides, and the generator writes the result from those and the layer table. Protect the small cold override file instead of the large generated one.

**A layer table.** We suggest keeping it one file, restructured so that a new package in an existing family is no new line: folder patterns on the rows and in the lists of what may import what, the prose a package says it holds taken from its doc comment, and every list one entry per line, sorted. A pattern is a path with one trailing ellipsis, not an expression. If the file still changes in more than one landing in four after that, split it into one file per layer joined by a generator, and write down why first.

**An architecture document.** Its two hot regions become generated blocks and the prose stays: the table of packages still to build is rendered from the layer table’s `planned:` list into a marked block, and the decisions section becomes two sentences of prose plus a generated index of one line per record, built from the records’ front matter. Each record stays a file of its own.

**A build file.** A `.PHONY` declaration on the line above each target, no shared line. Each generator adds its generate and check commands to two lists from its own block, and the two recipes that run every generator loop over those lists, so a new generator is one new block at its place and no edit to a shared recipe. If blocks appended at the end of the file keep colliding, split by target family with an include, as Bazel splits by package; hold that until the first two changes are measured.

**An answers file.** We suggest a folder of entries, one answer per file, and the fingerprint keyed to the fact: for an answer that a package imports something, the sorted import list of the package’s non-test files. An unrelated edit then renews nothing, and a change to the fact fails the answer until a reason is recorded.

**A surface listing.** The listing carries its digest in its header. A change to the public surface adds a note, a file with a date and a reason of a few words, and the check is that when the listing differs from the base’s, the change adds a note. Marks, when there are any, live per package.

**Gate registries that stay as they are.** A members list, a protected-path list, a baselines file and an exemptions list change a few times in three days, each change deserved its verdict, and each is protected whether it is one file or a folder. Leave them. The count in a baselines file is a ratchet: two changes lowering the same count meet on purpose, and the answer is to add them. Turn one into a folder only when it gets in the way, and protect the folder by pattern when you do.

**Wiring files.** An entry point that fills the ports is one owner by design. Keep it hand-written while the set is small, with each port’s fill on its own line, sorted by port, so two fills merge. Move the per-command usage text out of the switch file into each command’s file, joined by a constant.

## Advice: shared counters

Two branches that both take "the next free number" collide as surely as two edits of one line. Three patterns, and where each fits:

- **Ids assigned at landing.** The author writes a provisional id; the landing step allocates the number, rewrites the provisional id everywhere in the change, and records the allocation in its own commit. This fits an id with a public grammar that stays numeric and frozen, such as a rule id. A reference from one branch to an unlanded id is refused by the check, so a half-assigned id cannot land. The rewrite touches generated outputs, which landing regenerates anyway. Build it when two rule changes first collide; until then whoever dispatches the work assigns the number in the ticket, which is the same thing done by hand.
- **Slug or content-derived ids.** This fits an id with no public grammar: a decision, a note, an item still to build. A slug is a permanent id and one home. Records already numbered keep their numbers. Two authors choosing one slug is the only collision left, and it is a real one worth a conversation.
- **Per-author ranges.** Each builder gets a block of numbers. This fits nothing: it puts the roster into permanent ids and wastes numbers. Rejected.

Numbers allocated by the host system, such as a pull request’s, are safe. Counts that are ratchets are not ids; see "the principles applied to hot files".

## Advice: what stays as it is, and why

- **Generated outputs stay committed** where there is no hosted CI to build them: the land check, the import linter and the docs test read them from the tree. A repository with CI can leave them out (the cli guide names the tradeoff).
- **One layer table stays one file**, until it fails the one-in-four measure.
- **The shrink-only ratchets stay.** They are hand edits on purpose.
- **A large shared registry kept by one integrator is affordable for a few people and not for a queue of builders** (linux-maintainers). The counter-example is the reason to lay files out as above, not a reason to avoid it for a small team.
- **A change to the stamp’s key or to when a landing is allowed is not a file layout question.** It is in the gates guide.

## Advice: adding a list to a repository

These steps are our suggestion.

1. Ask whether the list grows by one entry per feature. If it changes a few times a month, leave it one file, one entry per line, sorted.
2. If it grows per feature, make the entry a file in a folder, with a name that cannot collide (a slug, a package path, a pull request number).
3. Put each fact in the entry that it describes. If a column of prose in the old table was written by many authors, it was a fact kept away from its thing.
4. Write the generator that joins the folder into the one table a reader needs, sorted by a key in the entries so no order list exists. The generated file is committed and marked generated.
5. Hold it with the generated-file check, and write one test that walks the joined result for the rules that were columns ("every entry has an example").
6. If entries have goldens or fixtures that need protection, protect the folder by pattern, so a reviewer’s verdict covers one entry.
7. Keep digests of the current state out of hand-written files, and numbers from a shared counter out of entries.

## Advice: words used about shared files

- **Judge, judge file:** the judge is the trusted program, built from the base, that decides whether a change may land; a file it is built from is a judge file and is protected like a golden.
- **Generated output:** a file a program writes from other files; it says so at the top and is refused when edited by hand.
- **Generated-file check:** the check that runs every generator in memory and fails when a committed output differs from what it would write.
- **Landing step:** the step that moves a reviewed change onto the main branch, run by the repository’s trusted code from the base, not from the change.
- **Base:** the main branch at the point the change is landed on; the change is the head.
- **Verdict:** a record, kept in the repository, that an independent reviewer read a protected file at one exact content and accepted it.
- **Protected path:** a file or folder, or a pattern with one star segment, whose change needs a verdict because it can weaken a check.
- **Ratchet:** a count that may only fall; a change that would raise it fails.
- **Surface listing:** a generated list of the public names a package exports, used to see that a change to the public surface was meant.
- **Fan-out answer:** a recorded reason why one package imports many others, so a rise in the count is a reviewed decision.
- **Front matter:** the block of fields at the top of a document, read by the generators that index documents.

## Advice: shared code, one owner and one export

The first part of this guide is about files that many builders edit. This part is about code that many programs need. A mechanism that two programs both write (an atomic file write, a lock, a digest of a file, a walk of a tree, a judgment of whether a program is trustworthy, a golden-file helper) gets written a third time unless something stops it. Builders do not copy on purpose. They do not see the earlier copy, because a search by name finds none of them: copies are called `Put`, `replaceOnce` or `enqueue`. What the rules ask of shared code is in the first half; what follows is advice. The examples are Go. What carries over to any language is the shape: one owner for each capability, one list that a person and the gate both read, and a ban on the primitive outside the owner.

## Advice: what counts as shared

The test is one of mechanism, not of policy: would a fix to this code have to be made in every program that has it? A write that is to survive a crash, a lock that is to be released when a process dies and a digest that is to match across tools are shared. The look of a screen, the name of a command and the text of an error are policy: they differ on purpose. Keep one list of what is already shared, with the owner of each item. In a repository that has it, the list is the registry under "one registry read by a person and the gate", and the listing is rendered from it rather than kept by hand.

## Advice: one registry read by a person and the gate

We suggest one row in a registry file for every capability that more than one package or program needs; the rest of this section describes that suggestion. The file is one row per line, sorted, so two builders adding two rows do not conflict. A row has seven columns.

| Column | What it holds |
|---|---|
| capability | a short name, such as "replace a file atomically" |
| owner | the package in this repository that owns it, or the shared module's package once it has moved |
| export | the one function or type to call |
| shared | the shared module's package and export, if it has one |
| primitives | the low-level calls the capability owns, such as renaming a file or hashing bytes |
| status | `local` (owned here), `shared` (owned by the shared module) or `later` (named, not built) |
| since | the tag of the shared module from which the row is shared |

Three things are rendered from the registry by the generator, so no one writes them by hand. The first is the lint bans: one ban per primitive outside its owner, each with the export in its message. The second is the instruction block that tells an agent what to read before writing a helper. The third is the shared column of the export listing. A generated-file check holds all three, so a row without a ban, or a ban without a row, fails the build. A repository test also fails a row whose owner package does not exist and a row whose export is not in the shared module's listing at the pinned tag. Removing a row narrows a gate, so the registry is a protected path: a change to it needs an independent reviewer's verdict.

## Advice: when to move code

Inside one repository it helps to move the second copy of a mechanism to a leaf package at once, because a leaf is free to create. The rule of three is a rule for an abstraction whose shape is still unknown, where waiting for a third example stops you from guessing the wrong interface. The shape of plumbing is known, so it is not waiting for a third. A copy that a boundary forces, such as two contexts that may not import each other, is best kept as a baseline row with a date by which it is zero, not as an exception without an end.

## Advice: the order of a move

A mechanism moves in five steps, each its own change.

1. Make it a leaf in the program that has it, with a test.
2. Write a design note in the shared module's repository, with a section on what is left out and the libraries looked at, and read by someone other than the author.
3. Change the shared module, with tests, a line in its changelog and a tag.
4. In each consumer, a change that bumps the tag and deletes the local copy or lowers its baseline row.
5. Set the registry row's status to shared.

We suggest no `replace` directive and no branch pin to reach an untagged change, so a reader of the consumer's history sees what it ran.

## Advice: versioning

We suggest tags only. Below 1.0, a new capability is a minor version and a fix is a patch. It helps to say a break first in the changelog and to move every caller the owner keeps in the same change. A separately versioned module in the same repository, such as one for the interface code, has its own tag line. The consumer's release report prints how far it lags, in minors, per module, and lists the waivers that wait on a bump. It reads, for example, "one module lags three minors; three waivers wait on it".

## Advice: deprecating the local copy

A `// Deprecated:` comment is not a deprecation, because nothing fails when it is ignored. We suggest that a deprecation be two things the gate can read: a baseline row for the copy (path, lines, a ticket and the date by which it is zero), and a ban whose message names the export to use. The change that takes the shared export deletes the copy. A copy that has to stay for a while is a row that only falls.

## Advice: how a bump is reviewed

We suggest that a bump be its own change, apart from any feature. It helps when the body names the tag range and quotes the changelog lines, when the reviewer reads the diff of the shared module over that range and says so in the verdict, and when the release tier runs a module-verification command so that the download matches its checksum. When the package that changed is one that confines paths, judges a program, takes a lock, runs a child or writes a file, we suggest a security reviewer, because every consumer inherits the change.

## Advice: what to read before writing a helper

Before adding a function that writes, locks, sums, walks, trusts a program, isolates a test or compares a golden, it helps to look for what exists. We suggest three reads: the registry file, the list of the shared module's package at the pinned tag, and a search of the repository for the primitive. If they still write the function, it helps to say what they read, in a `Reuse:` trailer on the commit:

```
Reuse: read the registry rows for atomic replace and digest and the shared module's write package; its write keeps no owner of the file, and this one has to.
```

The ban catches a call to the primitive. The trailer catches the copy that was restructured so the ban cannot see it, by making the builder say what they looked at. A trailer can be written without reading anything, so it is weak evidence, but it puts the omission in front of the reviewer, who asks: which row did you read, and what in it did not fit? The same three reads can be rendered into the agents' instruction file from the registry.

## Advice: measuring the copies that remain

Two measures keep the count honest. A clone detector over every non-test source file, at 60 tokens, sees copies across packages; its count of clone groups goes into a baseline row that only falls. We suggest a detector that works on tokens: it ignores identifier names, so a copy with every name changed is found too. For a copy that already exists, until it moves to the shared module, we also suggest a row in a list of copies, with the original, what may differ and why, and that a test fail if the copy differs in any other way.

## Advice: words used about shared code

- **Capability:** one mechanism that more than one package or program needs, such as an atomic write.
- **Owner:** the package that holds the one implementation of a capability.
- **Export:** the function or type that callers use, so that no one calls the primitive.
- **Primitive:** a low-level call a capability is built from, such as a rename or a hash of bytes; the ban is on this call outside the owner.
- **Leaf:** a package with no imports from the rest of the program, so any package may import it without a cycle.
- **Copy:** a second implementation of a capability, listed with a reason and a date by which it is zero.
- **Drift list:** the list of copies taken from another repository, each compared with its original by a test.
- **Bump:** a change that moves a consumer to a new tag of the shared module.
- **Lag:** how many minor versions a consumer is behind the latest tag of the shared module.
