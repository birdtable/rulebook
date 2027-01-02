# Changelog

## [2.0.0] - 2026-11-05

### Changed

- `send` takes one object.

### What consumers change

- Pass `{ to, body }` to `send`; the codemod `send-object` does it.

## [1.4.0] - 2026-10-02

### Fixed

- A retry no longer sends twice.
