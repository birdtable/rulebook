# Liquid themes

Type: guide. Status: current. As of 2026-12-22.

This is the guide of the liquid part. It sums up what the rules of this part offer a theme written in Liquid. Each sentence carries its own word, and every rule of this part is a "may".

## Purpose

A theme breaks on a missing reference or a live edit. This guide covers the checks at commit, push and release.

## 1. Commit

Every JSON file and section schema may be parsed. Locale files may be checked for every key of the default locale, with today's gaps in a baseline that only shrinks.

## 2. Push

Every reference may be resolved and every block tag closed, the platform's theme linter may run with the repository's config, and layout files may be scanned for secrets with a narrow allow list.

## 3. Release

A release may push to an unpublished theme and preview the main pages before publishing, so that a change never goes straight to the live theme.
