# The byte budget

`.size-limit.json` holds one budget per kind of file of the built output. Set each limit to what the first
build measures, and drop a kind the build never makes: an entry whose path matches no file fails.

After the build, at push:

```sh
size-limit
git show "$(git merge-base HEAD origin/main)":.size-limit.json > "$old"
node shrinks.mjs "$old" .size-limit.json
```

`shrinks.mjs` fails a limit that rose, an entry that went and an entry measured another way. It does not
hold the dependency list, and it knows no exemption. size-limit 14 needs Node 22.19 or later.
