# gates.exemptions.4

## Built in
No pinned tool. nolintlint require-explanation asks a nolint for words only.

Two parts, so two bindings (pairs/<n> here is pairs/gates.exemptions.4/<n>).

## 1. exit-fields
Job: Require every allow-file entry to give a reason, an exit, an owner and an expiry.
Reads: //nolint comments in Go sources and the rows of allow files, at places the run gives. A //nolint carries '<reason>; exit: <file>; owner: <who>; expires: YYYY-MM-DD' after the directive; an allow file is JSON, a list `allow` of {entry, reason, exit, owner, expires}. That form is mine: gragas's allow lists (gate/hooks.allow, gate/os-code-allowlist.txt) carry no owner or expiry. gragas's gate/exemptions.yaml is not read: gragas holds it.
Message: `<file>:<line>: an exception needs a reason, an exit, an owner and an expiry: add the missing one`
Bad pair: the allow-file row gives no owner (one tree). A //nolint comment is not read by either part.
Also refused, with no pair of its own: a missing reason, exit or expiry, and the same in an allow-file row.
Misses: An exit that names the wrong artifact; other forms of disable than //nolint.

## 2. exit-expired
Job: Fail a //nolint disable or allow-file entry whose expiry is before the date the run is given.
Reads: //nolint comments in Go sources and the rows of allow files, at places the run gives. A //nolint carries '<reason>; exit: <file>; owner: <who>; expires: YYYY-MM-DD' after the directive; an allow file is JSON, a list `allow` of {entry, reason, exit, owner, expires}. That form is mine: gragas's allow lists (gate/hooks.allow, gate/os-code-allowlist.txt) carry no owner or expiry. gragas's gate/exemptions.yaml is not read: gragas holds it. The run's date.
Message: `<file>:<line>: expired on <date>: remove the exception, or renew it with a new expiry and reason`
Bad pair: the allow-file entry is past (run date 2026-12-23) (one tree).
Also refused, with no pair of its own: a past //nolint.
Misses: The renewal count; a cap on how far ahead an expiry lies (no number is ruled).
