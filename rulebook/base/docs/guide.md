# Docs and vocabulary

Type: guide. Status: current. As of 2026-12-22.

This is the guide of the docs part. It says how a project keeps what it writes true and readable. Each sentence carries its own word: "must" is held by a rule of that strength, "should" is the expected way, "may" is a choice, and "advice" is a suggestion no rule holds.

## Purpose

A document that has stopped being true misleads with confidence. The rules of this part cover docs held to the code, glossaries and retired words.

## 1. Words

Each set of words that two programs share must have one definition, and a code that a machine reads is kept apart from its sentence in a closed, documented set. Text a program prints, the README and the how-to guides must carry no code identifier, no internal jargon from a listed set and no internal document path, register, issue, rule or decision id. Those must go in the register, the design notes and commits.

## 2. Voice

A tracked file must not hold an em dash, text a program prints holds no semicolon, and headings are in sentence case. Written output must put the point first and be honest about what it knows. Printed text must carry no joke, aside or personality, a status row must be a fact, and a check must refuse filler words and the form that denies one thing to assert another.

A measured figure may carry its date, the machine and whose measurement it is, a claim about outside behaviour may cite a source and what it says, and a document that generalises from one machine may say so.

## 3. Freshness

Every document must carry its type, status and version or date, in typed front matter, one fixed header line or a status paragraph, read by one schema. Indexes must be generated from it and never written by hand. The docs folder must hold typed documents that are true now and marked records; epics, handovers and run notes must live outside it.

A document that no program generates must carry a date and read as a record of that day. A change to the date alone must be reported, and a superseded section must carry a dated note naming its replacement, which links back. A current fact must be stated only where a check holds it, and a document must say what is built and what is only designed. A decision must never be edited in place: a new record supersedes it by number, the old one is marked, and the links point both ways.

## 4. Links and references

Documents must have no broken file link or anchor, checked offline in the gate. External links must be checked by a separate command that runs during a release without blocking it, and never in the gate or on a schedule. A comment, document or code must not cite a rule, decision or ticket that does not exist. A path in backticks must resolve or be said to be dead, a dependency version named in prose equals the lockfile's, and a sentence claiming a workflow runs a command is checked against the workflow files.

A comment may be kept from restating a fact that has a home elsewhere.

## 5. Samples

Code in documents must use the real interfaces: every import in a code block resolves, every block compiles or type-checks, and the install and upgrade steps of a guide are run as written by a test. A README must keep the shape of its kind: a directory's says what is here, how to run it and where the rules are, a package's says what it is, exports, may import and how it is tested, and a command line product's has a fixed order of parts.

A change in behaviour that a user can see (a flag, an exit code, a JSON field, a command, a configuration key, a written file) must touch its document in the same commit, or the commit says that no document changes.

