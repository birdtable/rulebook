#!/bin/sh
# ts.lint.5 and ts.lint.7 alone. In the rulebook checkout, after the pairs are green in the same job.
# RUN is the link of that hosted run.
set -eu
: "${RUN:?set RUN to the link of the hosted run that showed the pairs}"
gragas decision new --slug decide-active-ts-lint-5 --title 'ts.lint.5 becomes active' --text "The hosted run ""$RUN"" showed its example pairs: the check finds findings of the recommended and strict type-checked sets, and passes the good example. Active, it fails a check where on trial it warned. A project with a finding fixes it; a line of its own that sets an option of one of these rules, such as the names no-unused-vars passes over, still holds." --apply
gragas rule promote ts.lint.5 --decision decide-active-ts-lint-5 --apply
gragas decision new --slug decide-active-ts-lint-7 --title 'ts.lint.7 becomes active' --text "The hosted run ""$RUN"" showed its example pairs: the check finds findings of the type-checked stylistic set, and passes the good example. Active, it fails a check where on trial it warned. A project with a finding fixes it; a line of its own that sets an option, such as which primitives prefer-nullish-coalescing passes over, still holds." --apply
gragas rule promote ts.lint.7 --decision decide-active-ts-lint-7 --apply
