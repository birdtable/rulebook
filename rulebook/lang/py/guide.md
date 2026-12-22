# Python

Type: guide. Status: current. As of 2026-12-22.

This is the guide of the py part. It holds what only Python has. Each sentence carries its own word, and every rule of this part is a "may": the guide describes a development cycle a project may take up.

## Purpose

Python finds many mistakes only when the line runs. The rules of this part cover the formatter and linter as checks, exact pins or hashes, the virtual environment behind the pins, byte compiling and an import smoke test, tests with workers and a type check, and a replay of a checked-in output.

## 1. Commit

The formatter may run in check mode and the linter without fixing, so that neither rewrites a file. The staged difference may be scanned for secrets against a reviewed allow list.

## 2. The environment

Requirements may be pinned at exact versions, or held in a lock file with hashes; a minimum version may give a fresh environment whatever is newest. The virtual environment may be built from the pins and rebuilt only when they change, so that a run may check it once and installs nothing when the check passes.

## 3. Push

Every source file may be byte compiled, which may find a syntax error in a file that nothing imports, and a smoke test may import every package in a fresh interpreter. Tests may run with workers from the pool, with a type checker as a member of its own. The program may run headless on a checked-in input, its output compared with a checked-in expected file that a person reads. The requirements may be scanned for known vulnerabilities.

