#!/bin/sh
git add -- internal/price/total.go
git diff --cached --stat
git commit -m "Fix the total"
