# The journey settings

`journeys()` in `shared.mjs` is a repository's Playwright configuration: Chromium and WebKit, at 1440 and
390 px, in light and dark. A journey imports `test` and `expect` from `journey.mjs`, which fails it on a
console error or warning, an uncaught error, a blocked content security policy and a secret-shaped value on
the console. `expectAccessible(page, known)` is called on each page state.

`allowedConsole` and the known accessibility findings are kept in files of their own, and `shrinks.mjs` fails
an entry that the merge base did not have.

What it does not hold: keyboard order and focus, pixel comparison, and which journeys exist.

The browsers of the pinned release are installed with `playwright install --with-deps chromium webkit`.
