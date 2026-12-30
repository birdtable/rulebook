# package-pins

The check of a pnpm repository's pins. It is **not in a release**: it has no row in `rulebook/checkers.jsonl`, so no
rule is enforced by it.

It reads the manifests, the settings as `pnpm config list --json` prints them, the Node version file, the
allowlist's reasons and the deploy files. `held/pnpm/README.md` shows the command. Of the
`pnpm-workspace.yaml` beside the root's manifest it reads the top keys' names only: `includes` takes settings from a
config dependency, which it does not read, so it is a finding, as is any top line that is not a plain `name:` or
a `- ` item.

A finding is a version that is not exact (in a manifest, in `overrides` or added by `packageExtensions`), a
local-path link, a pnpm floor that is not one minimum of the pin's major, two versions of one dependency across the
workspace, a sibling not linked with `workspace:`, a package manager not pinned, an install script allowed
with no owner and reason, and a second Node major. Exit 0 with none, 1 with findings, 2 when a file cannot be
read.

## What it does not see

- The workspace's packages: the manifests judged are those named on the command line, and `packages` of
  `pnpm-workspace.yaml` is not read.
- The settings are the caller's listing, which counts the machine's own settings with the project's.
- `configDependencies`, `patchedDependencies`, `onlyBuiltDependencies` and the other build lists beside
  `allowBuilds`, and the settings that name a Node version (`useNodeVersion`, `nodeVersion`) are not judged.
- A deploy runtime is a `nodejs<n>.x` anywhere outside a comment, not the value the deploy tool reads.

It has no binding in any rule, so it stays out of the release and no rule is enforced by it.
