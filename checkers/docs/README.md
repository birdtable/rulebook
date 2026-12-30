# docs

The rulebook's checks of a project's documents and the files they name. `check(input)` returns `findings` and
`notJudged`; it reads only its input. An unfilled place or nothing to judge leaves an entry `notJudged` with the
reason, never a pass, and so is a pattern of a place that matches nothing, a register row or a status that cannot
be read, and a decision that may have moved. No rule is held by it yet.

`docs-freshness-3-date-only` is not judged where a pattern the merge base's `docs-folder` named is named no more.

A doc is a Markdown file under the place `docs-folder`. Its header is its front matter, or a line that starts
`Status:`. `decisions` is the place of the decision records, whose ids stand in their headings; to
`docs-freshness-5-unmarked` a record with no numbered heading is known by its file's name. A file that holds several
decisions is judged by its first status.

| Entry | Red |
| --- | --- |
| `agents-tickets-8-no-row` | an id written in a file, of a kind the register (place `tickets`) holds, with no row there |
| `agents-tickets-8-no-link` | an open row of the register with no issue link |
| `agents-tickets-8-twice` | an id with a second row |
| `docs-freshness-1-header` | a doc, the index (place `docs-index`) apart, without a type, a status and a version or as-of date |
| `docs-freshness-1-index` | a line of the index that is not the one made from that doc's header, or a doc with a header and no line |
| `docs-freshness-2-working` | a doc whose type or name is one of working material |
| `docs-freshness-2-untyped` | a doc with no type, or one outside the lists; generated files and the index are passed over |
| `docs-freshness-3-date-only` | a doc whose date moved since the merge base while its words did not |
| `docs-freshness-3-back-link` | a `> Superseded` note without a date or a replacement, or whose replacement does not link back |
| `docs-freshness-3-no-date` | a doc with a header and neither an as-of date nor a version; generated files are passed over |
| `docs-freshness-5-edited` | a decision file accepted at the merge base, since removed or reworded |
| `docs-freshness-5-unmarked` | a supersession that one of the two records does not say |
| `docs-freshness-8-doc` | the digest of a tracked file written by hand in a Markdown file |
| `docs-freshness-8-source` | the same in any other file |
| `docs-links-2-decision` | a decision id, written in any file, with no record |
| `docs-links-2-rule` | a rule id of a topic in the list (place `rule-list`) that the list does not hold |
| `docs-links-3-path` | a path in backticks in Markdown that is not in the tree, unless its sentence says it is gone. A path into a built or installed folder (option `built`) and a changelog (option `history`) are passed over |
| `docs-links-3-claim` | ``CI runs `x` `` where no workflow holds `x` |
| `docs-links-3-version` | a version written beside a name that `pnpm-lock.yaml` or `go.mod` holds at another, outside a changelog |
| `docs-samples-1-untested-step` | a guide (place `install-guides`) with numbered steps and a code block that no test file names |
| `docs-samples-2-package` | the README of a code folder without one of its parts |
| `docs-samples-2-folder` | the README of any other folder without one of its parts |
| `docs-samples-2-product-order` | the root README, where there is a `cmd/`, without its parts in their order |
| `docs-samples-5-heading` | a profile page (place `profiles`) without the headings of place `profile-headings` in order |
| `docs-samples-5-page` | a project of the list (place `project-list`) with no profile page |
| `docs-voice-1-dash` | an em dash in a file |
| `docs-voice-1-heading-case` | a later word of a heading capitalised and not in the list (place `name-list`, if filled) |
| `docs-voice-2-filler` | a word of the list (place `filler-list`) |
| `docs-voice-2-not-but` | the not-X-but-Y form. A contrast whose second half is a clause of its own passes |
| `docs-glossary-4-jargon` | a word of the list (place `jargon-list`) in the root README or a how-to (place `howto`) |

A register row's status is `open`, `closed` or `done` (option `statuses`).

The lists of types, working material, words for "gone" and README parts are options (`types`, `working`, `gone`,
`readmeKinds`); the place `readme-kinds` adds to the last. The lists read from a place are JSON.
