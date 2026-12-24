# The byte budget

`.size-limit.json` holds one budget per kind of file of the built output. Set each limit to what the first
build measures, and drop a kind the build never makes: an entry whose path matches no file fails.

After the build, at push:

```sh
size-limit --config .size-limit.json
node shrinks.mjs "$(git merge-base HEAD origin/main)"
```

Keep `--config`: without it a `size-limit` key in `package.json` is the budget that gets measured. A `size-limit` key in
`package.json` is a finding. With no merge
base `shrinks.mjs` exits 2, so the checkout needs the main branch's history.

A base that has no budget in this folder and one in a folder that is gone is exit 2: after a move, give the old path from the
repository's top as the second argument. A file still committed at the old path counts as another package's own.

`shrinks.mjs` fails a limit that rose, an entry that went and an entry measured another way. It does not
hold the dependency list, and it knows no exemption. size-limit 14 needs Node 22.19 or later.
