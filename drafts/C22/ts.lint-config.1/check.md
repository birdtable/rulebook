# ts.lint-config.1

## Built in
No. ESLint bulk suppressions hold counts and let the file grow. This is the line half of the old suppressions ratchet.

One part, one binding.

## 1. suppressed-file-lines
Job: Count the lines of every suppressed file in --before and in --after. Fail a file that grew.
Reads: eslint-suppressions.json and each file it names, renames followed. Takes two folders, --before and --after, and runs no git; the runner fills --before from the merge base.
Message: `<path>: <m> lines, <n> before: a suppressed file does not grow`
Bad pair: the suppressed file grew (a change: before and after).
Misses: A file the base does not have; longer lines at the same count.
