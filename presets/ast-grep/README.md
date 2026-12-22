# ast-grep

`rules.yml` is generated from the rulebook by `gragas preset`.

A shared helper or key builder that a pattern hits takes a waiver on its line, `// ast-grep-ignore: <entry id>`, with the
waiver's id and reason in the comment above it, never a folder left out in the config.

The preset names no ignore list, and two things still pass unread:

- `ast-grep scan` skips hidden files and the files that ignore files such as `.gitignore` name. A hidden hook
  config such as `.lefthook.yml` is not checked for `gates.hooks.3` unless the run also reads hidden files
  (`--no-ignore hidden`). The same holds for `.claude/settings.json` (`gates.hooks.5`) and for the
  hidden lefthook file names (`gates.hooks.6`), and for the files under `.github/`, which the `gates.land.19`,
  `supply.workflows.6` and `supply.workflows.9` bindings read.
- The `tests.admission.12` rules read TypeScript test and fixture paths only, as their `files` lists say.
