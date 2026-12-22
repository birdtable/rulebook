# package-pins

The check of a pnpm repository's pins. It is **not in a release yet**, as no checker in this folder is, so no
rule is enforced by it.

It reads the manifests, the settings as `pnpm config list --json` prints them, the Node version file, the
allowlist's reasons and the deploy files. `presets/pnpm/README.md` shows the command.

A finding is a version that is not exact (in a manifest, in `overrides` or added by `packageExtensions`), a
local-path link, a pnpm floor that is not one minimum of the pin's major, two versions of one dependency across the
workspace, a sibling not linked with `workspace:`, a package manager not pinned, an install script allowed
with no owner and reason, and a second Node major. Exit 0 with none, 1 with findings, 2 when a file cannot be
read.
