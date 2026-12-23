# TypeScript

Type: guide. Status: current. As of 2026-12-22.

This is the guide of the ts part. It holds what only TypeScript has. Each sentence carries its own word: "must" is held by a rule of that strength, "should" is the expected way, "may" is a choice, and "advice" is a suggestion no rule holds.

## Purpose

TypeScript's types are only as good as the settings that check them and the values let past them. The rules of this part cover the strict compiler, the lint engine, Node's ES modules and type coverage.

## 1. The compiler

The type check must report no error in application and infrastructure code under the strictest flags. Flags must reach the strictest base one flag for each change, the list of flags that are on must only grow and strictness must never go down. A flag left off on purpose must be recorded with its reason and pinned off by a test.

One strictest compiler core must be shared by every project, in two module modes: a published library compiles with `nodenext` resolution, composite, and emits declarations to `dist`, and a bundled app uses bundler resolution with no emit. Each project file must extend that base, set only `lib`, `types`, `jsx`, `paths` and `outDir`, and a base option set in a project file must fail.

## 2. Types

Source must hold no explicit `any`, no forced type assertion and no non-null assertion: a value must be narrowed or parsed. There must be no `@ts-ignore` and no `@ts-nocheck`; `@ts-expect-error` needs a description, and every suppression must carry a reason and a ticket. The count of values that escape the type system must only fall.

A value from outside must never be cast to a type. It must be parsed against a schema or typed by the generated client, and the exported signature of a core module must hold no `any`, unparsed `unknown`, raw JSON or untyped record. A function exported from a module must declare its return type, and a dependency must ship its own types or have a types package in the lock. Time must enter through one clock port, with instants as one branded type and `Date` constructed only in the clock adapter and the file reader.

Ids may be branded, so that one kind cannot be passed for another, and types may be used so that a wrong program does not compile, with exhaustive unions and parsed values.

## 3. Lint and errors

There must be one lint configuration for the project's chosen engine, with every rule an error, and a warning only where the rulebook itself ships one, and a rule a project adds must arrive as an error. Type-aware correctness rules must run as errors where they are cheap: no floating promise, no misused promise and no unsafe `any` flow. Type imports must be written explicitly and are free across layers. Schema declarations must pass the schema library's lint rules: no schema of any or unknown, strict objects, no throw inside a refinement and no schema built inside a function.

Page code must hold no empty block, empty catch or swallowed rejection: a catch must rethrow, return a typed result or show the user a state. A rethrown error must keep the original as its cause, a catch must not only rethrow, and shipped code must have no console output.

## 4. ESLint and the lint configuration

Where the engine is ESLint, bulk suppressions must be paired with a count of lines for each file, typed lint must never be cached across files, a lint cache may be used only for a configuration without typed rules, and the edit tier must lint the changed file through a warm server with an untyped configuration in under two seconds.

The suppression list must be seeded with every rule id of a new family and pruned as code is fixed. Test files must be linted without type information, with the function-length cap and the non-null rule off. Plain script files must be linted with the runtime's globals, root configuration files outside the compiler's include must be linted too, and build output, coverage, caches and infrastructure output must be excluded. The test lint plugin must be pinned exactly, with a test that its TypeScript range accepts the project's version.

## 5. Runtime, modules and packages

The Node version must be declared in the project template, one major version must appear in every declaration and one unit test runner must be used in every project. A short list of deprecated platform modules must not be used.

Exports must be named, with a default export only in a file a framework requires it in, listed by path. There must be no `enum` or `namespace`: a closed set is a union of literals or a schema enum. Packages must be ES modules only, relative imports must carry their extension, and `import()` and `require()` must take a literal path. Importing an exported entry must read no file, network or environment and start no timer or connection. Each module's tests must run with every sibling module unresolvable.

A published package's export map must have one subpath for each unit and no root barrel, and every entry must resolve in the packed tarball.

## 6. Schemas and gates

One schema library must hold the model. JSON Schema, types, table definitions and API contracts must be generated from it and held by regenerating and comparing, a second schema library must not be a dependency, and what the model exports must parse back to the same value. A gate written for Node must register its handler for uncaught errors first, refuse an empty subject, set the process's exit code and never exit before its last rule.

## 7. The development cycle

At commit, the format check may read without rewriting and check the lockfile against the manifest, and typed lint may be kept out of commit altogether. Installed dependencies and build output may be left untracked. The clean install and the browser install may run only when the lockfile or a pin changed, with the manifest's prepare step installing the hook so a fresh clone type checks.

At push, the type check and the typed lint may run as members of their own, on the pool's threads. Coverage may be left to release or on demand. A test of the project's own lint configuration may share one linter for each file, a service test may import the handler chain once for each file, and a unit test may stub the network so that an escaped call fails fast and names itself.

