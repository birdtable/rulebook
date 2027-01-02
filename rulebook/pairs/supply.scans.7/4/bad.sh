#!/usr/bin/env bash
set -euo pipefail
npm --prefix web audit --audit-level=moderate
