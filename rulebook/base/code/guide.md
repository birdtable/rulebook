# Code health

Type: guide. Status: current. As of 2026-12-22.

This is the guide of the code part. It says what keeps a code base readable and small as many hands add to it, and how each measure is read. What it states with "must" is held by a rule of that strength; what it states with "should" is the expected way, "may" is a choice, and "advice" is a suggestion no rule holds.

## Purpose

Code is read far more often than it is written, and it grows with every change. The rules of this part cover format, size, duplication, dead code, naming, comments, idioms and configuration.

## 1. Format and analysis

Code must be clean under one formatter and one import-order tool. The check must read the tool's output, not its exit status. The language's vet and static analysis must pass in the lint gate.

## 2. Size and complexity

A file over the line limit for its type must be reported without failing anything, and the number of files over a far larger limit must not rise.

The number of functions whose cognitive complexity is over 20 must only fall. A fall that comes with a rise in the number of helpers must count as no progress.

A function over 50 lines should be shown as a measure, beside the number of tiny helpers with a single use, and read change by change. A fall in length with a rise in helpers should read as no progress.

Size and complexity should be watched as a trend and a list of hotspots, which is churn times lines. They should be reported and not gated, with a declared list of exclusions, over a window set by release or ticket and never by days. A report should also name candidates for merging: a module with one importer that changes with it, modules that nearly duplicate each other, a port with one implementation and a private function with one call site. That report should block nothing.

## 3. Duplication and dead code

Duplicated blocks must only fall. A clone detector must measure them across packages, and a new clone must not be added inside a repository.

There must be no file that nobody imports, no unused export, in a shared package too, and no unused dependency or path alias. A project's own Go code may also be held free of the `//go:linkname` directive, with any exception listed in an exemption that expires.

## 4. Names

Identifiers must follow the language's case convention and one table of verbs and shapes for each layer, and must not stutter on the package name. There must be one scheme for file names, enforced by lint, and names of files, folders and routes follow one table. Each concept must have one spelling across the public surface: paths, parameters, flags, JSON fields and terms.

## 5. Comments

A comment may be judged by one question: does it say why, rather than what, without narrating the change.

A `TODO`, `FIXME`, `HACK` or `XXX` must name an issue in one shared pattern; a bare one is refused. Commented-out code must be refused by a lint check that is enabled by name. A disable comment must carry its reason.

Every exported name of a port or a shared API must have a doc comment that states its contract. Elsewhere a doc comment must be written only when it says more than the signature, and a comment that could be written from the line below it is a finding. A comment block must stay short, cite a ruling once, carry no decoration lines and no narrated history, and not restate types or facts that have a home elsewhere.

## 6. Idioms

The standard library must be used where it already does the job. A switch over an enum must cover every case. A long switch or ladder of conditions must be driven by a table, and the number of functions over the limit is ratcheted.

## 7. Configuration

A value that belongs to one installation must come only from the loaded configuration. Such a literal in code that is neither configuration nor a test must fail, and a default must be the program's own neutral choice, said once, never one installation's fact.

