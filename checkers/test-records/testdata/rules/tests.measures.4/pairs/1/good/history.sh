#!/bin/sh
# Makes the example's history in this folder, which holds no repository yet.
set -e
commit() { git -c user.name=example -c user.email=example@example.invalid -c commit.gpgsign=false commit -q "$@"; }
git init -q
mkdir -p src unit journeys
printf 'one\ntwo\nthree\n' >src/app.txt
printf 'a\nb\n' >unit/app.txt
printf 'c\n' >journeys/signup.txt
git add .
commit -m 'the app'
git rm -q unit/app.txt
commit -m 'drop a unit test' -m 'Test-Deleted: the journey holds the same lines'
