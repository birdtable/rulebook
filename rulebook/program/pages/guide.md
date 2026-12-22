# Pages

Type: guide. Status: current. As of 2026-12-22.

This is the guide of the pages part. It sums up what the rules of this part offer a repository of pages or documents. Each sentence carries its own word, and every rule of this part is a "may".

## Purpose

A repository of pages breaks by broken links, a stale index and a layout nobody looked at. This guide covers the checks at commit, push and release.

## 1. Commit

Links between pages and to assets may be resolved offline, with today's broken links frozen as a baseline that only shrinks. The index of pages may be checked against the pages on disk.

## 2. Push

Each page may have a rendered golden at one width, updated only by a person, a narrow-width check against sideways overflow and an accessibility engine. A repository with no code may have no push tier beyond the commit checks, and say so in its members file.

## 3. Release

The pack and the site index may be rebuilt on a fresh clone, and a build that skips either may be made to fail.
