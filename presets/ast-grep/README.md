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

In a project `gragas check` neither makes this run nor compares these rules with the project's config: it holds the
placed `rules.yml` to the release by its digest. Since 2.0.0, in a project with ast-grep rules of its own, check also
says that the rule file's entries were not held to the release, since the file is too large; it still compares the
file's bytes. So it does not say whether one of the release's rules was weakened, and it does not list the project's
own. Up to 1.5.0 such a project was held rule by rule. Check says `not checked` each time and does not fail for it.
`gragas check` takes about half a minute in such a project (35 s in our run, under 2 s without own rules). A project
that instead keeps its rules in a folder of its own, named second under `ruleDirs`, with no
`.gragas/presets/ast-grep/project.json`, leaves the release's rules held. The project's own gate runs the command above.
The proof of an example pair names its files, so a green pair does not show that a project's run reads them.

## Waivers and what stays unread

A shared helper or key builder that a pattern hits takes a waiver on its line, `// ast-grep-ignore: <entry id>`, with the
waiver's id and reason in the comment above it, never a folder left out in the config.

The preset names no ignore list, and two things still pass unread:

- The files that ignore files such as `.gitignore` name.
- The `tests.admission.12` rules read TypeScript test and fixture paths only, as their `files` lists say.
