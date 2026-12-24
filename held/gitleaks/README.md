# gitleaks preset

Holds `supply.secrets.1` with gitleaks 8.30.1: pin that version in the project's tool lock.

- `preset.toml`: the default rules; `package-manager-auth-token`, a literal token in `.npmrc`, `.yarnrc` or
  `.yarnrc.yml` (a `${NAME}` passes); and an allowance for the documentation example key only.
- `scan.mjs`: the one way to run it. Node with no dependency.

```sh
node scan.mjs --config .gitleaks.toml staged               # commit hook
node scan.mjs --config .gitleaks.toml history              # push gate, and a land tier: every commit and the working tree
node scan.mjs --config .gitleaks.toml range <base> <head>  # the commits a pull request brings
```

`range` is for a job that has commits to scan, and ends 2 on a range that holds none: a job that asked for a
range and got nothing has not scanned. A push gate calls `history`. A hook that calls `range` for each pushed
ref instead passes over a deleted ref, whose pushed sha is all zeros. For any other ref it first counts what
the ref brings (`git rev-list --count <pushed> --not --remotes=<remote>`): at 0, as for a tag or a new branch
on a commit the remote already has, it says "no new commit, nothing to scan" and does not call the script. A
line of its input that it cannot read stays red.

The project's `.gitleaks.toml` extends the preset and adds its own allowances, such as reviewed path allowlists.
The path is relative to the repository's root:

```toml
[extend]
path = "<where the preset is>/preset.toml"

[[allowlists]]
description = "Why these hold no secret"
paths = ['''^testdata/fixtures/''']
```

Keep the file's name. gitleaks's default allowlist skips every path that holds `gitleaks.toml`, so a preset
copied in under that name is never scanned.

gitleaks's default list of paths it never reads comes with the default rules, and a project's config cannot
take a path off it. The lock files on that list are read all the same: `scan.mjs` hands each to `gitleaks stdin`,
one run a file and revision, and names the file beside what it finds. Those are `package-lock.json`,
`npm-shrinkwrap.json`, `pnpm-lock.yaml`, `yarn.lock`, `deno.lock`, `Pipfile.lock`, `poetry.lock` and
`gradle.lockfile`. A finding there names no path gitleaks knows, so no path allowance and no baseline entry is
sure to hold it. It is accepted by its value:

```toml
[[allowlists]]
description = "Why this value is no secret"
regexes = ['''^<the value>$''']
```

gitleaks's default rules pass some paths over: lock files, `node_modules/`, several `vendor/` folders,
images, fonts, office documents, compiled files, `go.mod`, `go.sum`, `*.svg` and more (the list is in
`scan.mjs`). Every scan hands these to gitleaks on standard input:

- a lock file, outside `node_modules/` and the `vendor/` folders gitleaks names, tracked or not: every rule
  reads it
- every other tracked file on the list: it is asked for a private key (the rule `private-key`) and for
  nothing else, so a token there is not found. A config without that rule ends the run with 2

A file with a zero byte, a binary or an archive, is not read: one line names them all. On standard input no
path is known, so a rule or an allowance of yours that names a path does not apply to these files.

No scan reads these, and no line says so when it runs:

- a file among those passed over that git does not track, except a lock file; an untracked lock file under
  `node_modules/` or one of the `vendor/` folders gitleaks names
- a file in a repository inside the project, a submodule or an untracked clone, in the working tree
- what is inside an archive
- symbolic links, and in the working tree files gitleaks takes for binary

`history` starts gitleaks once for each version of each passed-over file, so a long history, or a committed
`vendor/` or `node_modules/`, makes the push gate slow.

Every scan redacts the value and ignores `gitleaks:allow` comments. A single accepted finding goes in a baseline
file (`--baseline <file>`, a gitleaks JSON report made with `--redact`). Each entry there records its exit
(`gates.exemptions.4`): add `reason` (naming a ticket, a decision or a measurement), `owner` and `expires`
(`YYYY-MM-DD`, its last day). An entry without them, or past its day, is a finding. That the reason's ticket
exists is for your gate to check. An entry matches its commit, so one still
in the working tree also needs the entry `gitleaks dir` reports for it. A `.gitleaksignore` at the root ends the
run, because gitleaks reads it wherever it is pointed.

It exits 0 with no finding, 1 with findings and 2 when the scan could not run whole: a range end that is no
commit, a range that holds no commit, a shallow clone for `history`, a git older than 2.36, a config that does not load, a file it may not
read, or any error gitleaks logs. gitleaks alone
ends 0 on a range it cannot resolve.

`range` and `history` read what each merge itself changed (`--diff-merges=remerge`), so merging main brings no
accepted finding back under a new commit; a merge of more than two parents is read against its first parent
too. Both read files the attributes call binary (`-diff`) as text. `staged` does that from git 2.41; with an
older git the push gate is what catches such a file.

The project's config must keep `[extend]`: without it, it holds only its own rules, or none, and passes.

`history` reads the working tree as it is, ignored files too; a local secret file there is a finding, unless
it is one of those above.
