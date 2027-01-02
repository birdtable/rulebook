#!/bin/sh
# Fired where a.js holds a forbidden word.
if grep -H -e TODO -e console.log a.js; then exit 1; fi
