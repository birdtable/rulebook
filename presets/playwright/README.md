# The journey settings

`journeys()` in `shared.mjs` is a repository's Playwright configuration: Chromium and WebKit, at 1440 and
390 px, in light and dark. A journey imports `test` and `expect` from `journey.mjs`, which fails it on a
console error or warning, an uncaught error, a blocked content security policy and a secret-shaped value on
the console. `expectAccessible(page)` is called on each page state. A skipped, focused, expected-to-fail or retried test fails
the run, and so does a journey that takes `test` from elsewhere.

The allowed console texts and the known accessibility findings are read from `allowed-console.json` and
`known-accessibility.json` beside the configuration, each a list of texts, `[]` to start with. At push, in that folder:

```sh
node shrinks.mjs "$(git merge-base HEAD origin/main)"
```

It fails an entry that the merge base did not have, and exits 2 with no merge base. A base that has no list in this
folder and one in a folder that is gone is exit 2 too: after a move, give the old paths, from the repository's top, as further
arguments. A file still committed at the old path counts as another package's own.

`guarded` is an annotation a test can also write for itself; the journey shows it, so read it there in review. The
no-skip reporter holds only as a configured one: don't pass `--reporter` to `playwright test`, which replaces the
configured list.

What it does not hold: keyboard order and focus, pixel comparison, and which journeys exist.

The browsers of the pinned release are installed with `playwright install --with-deps chromium webkit`.
