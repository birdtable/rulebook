# Shared files in a repository built by parallel agents

Type: guide. Status: current. As of 2026-12-23.

Many hands change this code at once. It stays workable when its parts are separate, shared code has one owner, and two unrelated changes rarely need the same line.

Imports run one way through named layers, and a lint rule or a test holds that, because a convention erodes. Modules meet through one public entry. Anything outside the program, whether a provider, a library or the operating system, is reached through an interface the core declares and an adapter implements. A provider's vocabulary stays out of the core, so replacing it is an adapter's job. Platforms get the same treatment: what differs between systems sits behind a library that names none of them, and a consumer asks what a server can do, not what it runs on.

Shared code lives in a few modules with an owner. It holds mechanism, while product policy stays with the program. A piece earns its way in with real consumers, and a copy that has to differ is listed with its reason, so that copies are a known cost and not a surprise.

Structure follows what changes together. Where a list grows with every feature, we prefer a folder of entries and a generator, and we keep a fact next to the thing it describes. A file that every change edits is a queue. Coupling and exported surface are watched as signals of where the boundaries are wrong.
