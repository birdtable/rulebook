#!/bin/sh
# Publishes every file named on the command line.
for file in "$@"; do
  cp -- "$file" public/
done
