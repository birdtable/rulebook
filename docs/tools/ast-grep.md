# ast-grep

`rules.yml` is generated from the rulebook by `gragas preset`.

## The run

A project scans with one command, from its root, with the path its `rules.yml` was placed at:

```sh
ast-grep scan --rule rules.yml --no-ignore hidden
```

`--no-ignore hidden` is part of the command. Without it `ast-grep scan` skips hidden files and reports nothing,
so these are never read: `.claude/settings.json` (`gates.hooks.5`), the hidden lefthook file names
(`gates.hooks.3`, `gates.hooks.6`), the files under `.github/` (`gates.land.19`, the `supply.workflows` entries
and others) and the files under `.storybook/`.

In a project gragas places `rules.yml` below `.gragas/presets/ast-grep/`, and `sgconfig.yml` names that folder under
`ruleDirs`. A project's own rules are files in another folder `sgconfig.yml` names; `gragas check` compares them with
the release's rules. A `.gragas/presets/ast-grep/project.json` is not read. Check does not make the scan: the project's
own gate runs the command above. The proof of an example pair names its files, so a green pair does not show that a project's run reads them.

## Waivers and what stays unread

A shared helper or key builder that a pattern hits takes a waiver on its line, `// ast-grep-ignore: <entry id>`, with the
waiver's id and reason in the comment above it, never a folder left out in the config.

The preset names no ignore list, and two things still pass unread:

- The files that ignore files such as `.gitignore` name.
- The `tests.admission.12` rules read TypeScript test and fixture paths only, as their `files` lists say.
