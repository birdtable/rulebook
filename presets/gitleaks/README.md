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

Every scan redacts the value and ignores `gitleaks:allow` comments. A single accepted finding goes in a baseline
file (`--baseline <file>`, a gitleaks JSON report made with `--redact`). A `.gitleaksignore` at the root ends the
run, because gitleaks reads it wherever it is pointed.

It exits 0 with no finding, 1 with findings and 2 when the scan could not run whole: a range end that is no
commit, a shallow clone for `history`, a config that does not load, or any error gitleaks logs. gitleaks alone
ends 0 on a range it cannot resolve.

`history` reads the working tree as it is, ignored files too; a local secret file there is a finding.
