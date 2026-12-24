# TypeScript

Type: guide. Status: current. As of 2026-12-23.

TypeScript's types are only as good as the settings that check them and the values allowed past them. This part closes both gaps.

Every project extends one shared strict compiler base, so strictness changes in one place and local files cannot quietly loosen it. A project that is not there yet climbs one flag at a time and does not slide back.

Inside the program, escape hatches such as `any`, assertions and suppressions are treated as debt that only shrinks. At the edges, data from outside is parsed against a schema instead of cast, and one schema model generates the other shapes so they cannot drift apart.

One lint engine with one configuration reports problems as errors, with type-aware rules where they are cheap. Errors are not swallowed, and a rethrow keeps its cause.

Code is shipped as ES modules with named exports and no side effects on import, so a caller can configure or fake a module before it does anything. Constructs that compile into runtime objects, such as enums, are left out. One Node major and one test runner keep what is tested the same as what runs.

The optional development cycle is about speed and honesty: commit checks only read, typed lint waits for push, installs happen when the lockfile or a pin changes, and unit tests fail fast if they reach for the network.
