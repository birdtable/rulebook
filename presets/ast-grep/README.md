# ast-grep preset

`rules.yml` is generated from the rulebook by `gragas preset`. It names no ignore list, and two things still pass
unread:

- `ast-grep scan` skips hidden files and the files that ignore files such as `.gitignore` name. A hidden hook
  config such as `.lefthook.yml` is not checked for `gates.hooks.3` unless the run also reads hidden files
  (`--no-ignore hidden`).
- The `tests.admission.12` rules read TypeScript test and fixture paths only, as their `files` lists say.
