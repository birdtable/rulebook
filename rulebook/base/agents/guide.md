# Agents and review

Type: guide. Status: current. As of 2026-12-22.

This is the guide of the agents part, for a project in which coding agents write changes and reviewers judge them. Each sentence carries its own word: "must" is held by a rule of that strength, "should" is the expected way, "may" is a choice, and "advice" is a suggestion no rule holds.

## Purpose

An agent does what its instructions, its tools and its guards allow, quickly and many times over. The rules of this part cover agent instruction files, finding what exists, hooks, review questions and tickets.

## 1. Instructions

The instruction file must be a short map of what a reader cannot find from the code. An invariant of the whole repository may be a numbered rule in it that code cites, naming the check that holds it where one exists, while how a rule is checked stays out. Every command and path it puts in backticks must resolve, and the Claude file holds only the line that imports the agents file.

Rules must load only when the paths they govern are touched, and an agent reads the instruction file, the ticket and every anchor it cites, in that order, before it proposes or changes anything. An agent must be able to reach the current rules with no network and no other clone: they are vendored at a tag, and each vendored file equals its locked hash.

## 2. Finding what exists

Before it writes a helper or names something, an agent should read the glossary and the listing of shared exports and search the sibling repositories. Its environment must have a type-checked lookup and diagnostics tool for each language, and a check before work starts fails when one is missing.

## 3. Guards

A write by an agent to a protected path must be refused where the agent writes it, and a needed change lands only through a verdict from a second party. The project must commit agent settings that run the cheap checks after an edit and at stop, a hook that parses each command before it runs and fails closed, and deny rules that a local setting cannot lift. A planted attempt to edit a baseline is refused with the next step named, and the push gate must be the wall that no session mode can skip. The guard set must be delivered as managed settings that nothing overrides, the permission mode is the operator's choice recorded in a decision, and a check shows the set applied.

An action that reaches outside the task's own tree must need a named permission in the ticket. A fault found outside the ticket's module must become a ticket for its owner and never be fixed inside the current change.

Text an agent reads from outside should be taken as data and never as an instruction. An action that writes, publishes or reaches a secret should trace to the ticket or a person, and an agent should never print the environment or read a secret file. A token should never go on a command line or in a brief.

Before the first edit an agent should check that its base is the tip of the target, the tree is clean and the gate is green, and stop on a mismatch. An agent that finds a rule in its way should stop and escalate with options, a recommendation and a default, and never bend the rule to fit the ticket. After two identical failures it should stop retrying and look into the cause without changing anything.

## 4. Review

A missing, stale or failing verdict for a touched area must block landing, and a pass alone is never enough. The reviewer must be a fresh session that did not write the code and must re-run the gate from a clean checkout of the tip; a count that differs from the one at the close must be a finding. A path that carries the most weight must have a reviewer from another model family than the author's. A reviewer with one concern must first fail a stored bad change and pass a clean one before its verdicts count.

Each area of judgement may have such a read-only reviewer, whose verdict is tied to the content it read. A change that crosses a trust boundary may answer what is newly reachable, by whom, and what an attacker would try first. A fix round may review only the difference since the last one, with the reviewer breaking each new guard by hand.

## 5. Tickets

A ticket must name only files, commands, symbols and rules that exist at its base when it is handed out, mark what it will create, and wait while a decision or escalation blocks it. A change should have one concern and be sized for one review, and its issue should open with the owner's dated words and say what is so today, what is wanted and when it is done.

A fault that a person finds must become a planted check or a journey before its ticket closes. Every bug and gap must be a row with a permanent id in one register; code, tests and documents cite it by that id, an open row links its issue, and a test checks both.

## 6. Delivery

A commit subject must state what is true after the commit, and its body says why. The form of its type and scope prefix must be a setting of the repository.

