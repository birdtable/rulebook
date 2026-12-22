# The pnpm supply settings

`pnpm-workspace.yaml` is copied to a repository's root, with its `packages` added. `install-scripts.json`
starts empty: a package goes on it, with an owner and a reason, in the change that sets it to `true` under
`allowBuilds`.

The settings need two things from the root `package.json`: `packageManager` (`pnpm@` and one version) and
`engines.pnpm` (the least version that reads these settings, `>=x.y.z` of the pin's major).

At commit and at land:

`check.mjs` lies in the rulebook's repository and is not in a release: the path below is that repository's.

```sh
pnpm install --frozen-lockfile --lockfile-only --ignore-scripts   # the lockfile matches the manifests
pnpm config list --json > "$config"
node checkers-held/package-pins/check.mjs --config "$config" --node-version .node-version \
  --installs install-scripts.json --deploy sst.config.ts package.json web/package.json
```

Name every manifest of the workspace, the root's first; `--deploy` names each file that sets a deploy
runtime, and is left out where nothing is deployed. Keep the listing outside the tree.

`npm test` here runs the pinned pnpm on planted faults, offline, on packages the test packs itself. It pins pnpm's
Linux x64 binary, so it runs there only.
