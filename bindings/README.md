# The layout of bindings/

A folder a rule: `binding.json` (the rule's `pairs` and `bindings` as they go on its line) and `pairs/<n>/`.
Every ast-grep entry was run by hand over its pair with ast-grep 0.51.0 (bad found, good silent), not by `gragas prove`.
A `places`, `checker` or `holds` member is a note for whoever lays the folder in, not a member of the rule's line.

`arch.ports.4` and `arch.ports.5` fill `files` from the places `layers.core` and `layers.domain`.
`service.contract.18` is a `check(input)` entry, tested in `checkers/structure/test`.

## The layer rules (rulebook-checks, checkers/layers)

`arch.layers.14` can be laid in. The other five say in their `holds` member why not yet, or how far.
The pairs are the checker's own, judged by `node --test checkers/layers/test/*.test.mjs`.
A pair's `boundaries.json` is what the job makes and its `places.json` what that side says; neither is a file of a project.
