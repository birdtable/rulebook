# The merge layer, the queue layer and the tiers

Type: guide. Status: current. As of 2026-12-23.

A gate is what stands between a change and main. We run it through one command, the same from a hook and from landing, so a pass means one thing wherever it happens. It works in a clean clone without helper tools, because a check that depends on someone's setup is not a check.

Checks are spread over the moments of a change's life by what they cost. Commit and push stay quick so people keep using them; slow checks run at landing, on the tree that would actually reach main; release adds what only a release can prove. A check too slow for its moment moves later.

We trust a check after seeing it fail on a planted violation. A missing tool or an empty input counts as red, since silence looks exactly like success. Existing debt is frozen in lists that only shrink, and exceptions carry a reason, an owner and an end date, so a new rule can arrive without a big cleanup first. The author of a change does not get to loosen what judges it.

## Landing and the queue

A rebase makes a new tree, and a new tree needs a new proof. With many builders, proofs set the pace of the queue, so we batch: a train of disjoint changes is proved once. Proving the next train ahead spends a runner to save time, and pays only when one is idle and trains rarely fail.

When two changes meet in a generated file there is nothing to judge: the landing step can regenerate it and prove the result. We prefer that to merge drivers in builders' clones, union merges or replayed resolutions, which either trust the wrong place or resolve content silently. A conflict in a hand-written file goes back to its author.
