# markdownlint

`gragas preset` writes `presets/markdownlint-cli2/shared.markdownlint.jsonc` from the book's bindings. A project's own
config names it by `extends`; in a project that pins a release, gragas builds it below `.gragas/presets/markdownlint-cli2/`
and prints the `extends` line. The file below is kept by hand.

Keep one config: carry the settings of a `.markdownlint-cli2.*` file into `.markdownlint.jsonc` and delete the old file.
`gragas check` reads one config, and a `.markdownlint-cli2.*` file comes before `.markdownlint.jsonc`, so an old file
that stays is the one it reads. The old file's other options, such as `ignores`, have no place in a
`.markdownlint.jsonc` and end with that file.

`.markdownlint-cli2.jsonc` turns on the ten structure rules of `docs.markdown.1` and nothing else. It is for a project
without gragas: export it from one shared place, and don't copy it into each repository.
