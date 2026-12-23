# markdownlint

`gragas preset` writes `presets/markdownlint-cli2/shared.markdownlint.jsonc` from the book's bindings. A project's own
config names it by `extends`. The file below is kept by hand.

`.markdownlint-cli2.jsonc` turns on the ten structure rules of `docs.markdown.1` and nothing else. Export it from one
shared place, and don't copy it into each repository.
