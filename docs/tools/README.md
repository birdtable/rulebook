# Tools

Notes on the tool configs made from the book, one file a tool.

## What a project adds itself

The book leaves these to each project.

- **lychee.** The book binds the offline check of relative links and anchors. External links are not bound:
  check them with your own command in the release recipe, never as a gate step (`docs.links.1`).
- **cspell.** The book binds British English.
  Your own words, your retired words (`flagWords`) and your brand strings are yours to list.
- **Vale.** Nothing is bound. If you run Vale, bring your own style files.
- **agnix.** Three checks are bound: `CC-MEM-018` (`CLAUDE.md` names `AGENTS.md` and does not import it),
  `CC-MEM-014` (over 200 lines) and `CDX-AG-009` (`AGENTS.md` over 32 KiB). Turn on any other check yourself. A
  secret in a skill file is gitleaks' work.
