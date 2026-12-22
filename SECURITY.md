# Security

The rulebook is data, not a program, but projects let it set their linters, gates and checks. A
rule or a binding that would weaken a project's security when followed, or text in the rulebook
that should not be public, is a security problem, and we want to hear about it.

## Reporting a vulnerability

Please report it privately, through GitHub's private vulnerability reporting: open the
repository's **Security** tab and choose **Report a vulnerability**, or go straight to
<https://github.com/birdtable/rulebook/security/advisories/new>. This is the only way to report one.

Please don't open a public issue or pull request for a vulnerability.

A helpful report says:

- the rulebook version (the tag, or `version` in `rulebook/rulebook.jsonl`);
- the rule id or the file and line;
- what following it does, and what it should do instead.

We'll answer in the advisory, work on a fix there with you, and credit you when it's published,
if you'd like.

## Supported versions

Fixes go into the latest minor version only.

| Version | Supported |
|---|---|
| latest minor (v1.x) | yes |
| older | no |

A problem in gragas itself, the program that reads the rulebook, goes to
[gragas's own security policy](https://github.com/birdtable/gragas/security).
