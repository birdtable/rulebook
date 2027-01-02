# infra-plan

The rulebook's checks over what a build and a plan wrote. Each reads a made file that a step before it wrote.

| Entry | Reads | Red where |
|---|---|---|
| `sst-deploy-2-plan` | made `plan`: `sst diff --json` | the plan deletes or replaces a database, bucket, queue, stream or identity resource |
| `lambda-bundle-1` | made `bundles`: a folder; `limits` | a bundle is over its limit in bytes, or has none |
| `supply-licences-6` | made `metafile`: esbuild's; `notices` | a bundled package is not in the notices, or the notices name one that is not bundled |

## The plan

Write it to a second name and give it the plan's name only when the command ended well, so that a plan that
failed part way is never judged:

```sh
sst diff --stage production --json >sst-plan.part && mv sst-plan.part sst-plan.json
```

## The limits

A map of each bundle's name to its limit in bytes: `{"api": 200000}`. A bundle is a file or a folder directly in
the named folder; a folder's size is the sum of its files. Source maps are left out.

## The notices

Each package is named on a line of its own, as `name@version`, alone or as a heading. A file that names none this
way is not judged. Where the notices cover more than one bundle, keep each metafile in one folder and name the folder.
