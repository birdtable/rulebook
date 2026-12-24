# release-presets

Checks of this repository's own rows, pairs, scripts and push hook. It is no checker of a project's, so no release
holds it and it has no row in `rulebook/checkers.jsonl`.

Nobody runs it over the repository yet: `.github/ci/checkers-node.sh` runs its test alone.

| Entry | Red |
| --- | --- |
| `preset-planted` | a bound row of a linter whose pair lacks a bad or a good side |
| `preset-bans-named` | a ban in a row's options with no message that names what to use instead |
| `own-scripts-gated` | scripts, and no step of `hooks/pre-push` that lints them or none that tests them |

A hook that lacks a step and hands on to `make` or `task` is not judged.
