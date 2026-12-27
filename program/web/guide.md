# Web interfaces

Type: guide. Status: current. As of 2026-12-23.

A page is read by people on many screens and draws what a server says. We keep it that simple on purpose: one place talks to the network, decisions live in plain functions that know nothing of the browser, and shapes shared with the server have one source. That keeps most behaviour easy to test and makes a changed contract show up early.

Appearance comes from tokens, so contrast and both colour modes can be checked once for every page. Words come from messages, data or the server, not from inside components, which keeps them in one place to read and change.

We would rather show less than show something untrue. A value nobody read appears as unknown with its reason, and old data kept after a failed refresh is marked as old.

Access is part of the layout, not a later pass: targets large enough to hit, text that can grow, motion that can be turned down, and height that survives a phone's browser bars.

For proof we measure named parts in a real browser. Pictures help a person judge, but a pixel diff does not decide a test, and taste is judged by people and a written rubric. The test cycle puts cheap checks such as token contrast and a small smoke run early, and the long browser suite at release.
