#!/bin/sh
git grep -l -I -E '^#!.*[/ ](ba|da)?sh( |$)' | xargs shellcheck
