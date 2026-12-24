# oasdiff

`severity-levels.txt` raises every rule that oasdiff 1.45.0 reports as a warning to an error (`service.contract.1`,
`.2`). After an oasdiff upgrade, add any new warning rule here.

Compare the committed contract at the merge base with the one generated now:

    oasdiff breaking --config <empty-file> --severity-levels severity-levels.txt --fail-on ERR <base> <revision>

Name an empty config file: without one oasdiff may take a project's own `.oasdiff` file, whose keys can hide findings
or change what fails.

## What your own gate adds

- Regenerate the contract from code before comparing, so that editing or deleting the committed file does not pass a
  break.
- With owned readers, a break is allowed when the contract number rises in the same change. Where you accept a break
  by a commit trailer, one for each finding, your gate reads the trailers and fails on one that matches no finding.
  oasdiff does neither.
- oasdiff passes over some breaking changes in an operation marked `x-stability-level: draft` or `alpha`. If that
  matters to you, your gate refuses the mark or checks those operations itself.

The file has not been run against a planted break.
