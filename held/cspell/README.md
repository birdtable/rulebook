# cspell

`cspell-base.json` is the shared spelling base (`docs.spelling.1`, `.3`): British English with compound words allowed.

Your own `cspell.json` imports it and adds only your own words:

    { "import": ["./path/to/cspell-base.json"], "words": [] }

A project that spells another variant sets `language` in its own file (`docs.spelling.2`). Keeping the import is for
your gate to check; cspell does not.
