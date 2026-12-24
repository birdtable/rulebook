# Liquid themes

Type: guide. Status: current. As of 2026-12-23.

A theme tends to break on a missing reference or a careless live edit, often with nothing to say so until a page renders. This part offers cheap checks for that. All of them are optional.

At commit, the theme's JSON and section schemas are parsed and locale files are compared with the default one. Gaps that already exist go into a baseline that only shrinks, so the check is not permanently red.

At push, references are resolved, block tags are matched, the platform's own linter runs and layouts are scanned for secrets, allowing for the public ids a theme legitimately carries.

At release, the theme goes to an unpublished copy and is previewed before anything is published, so the live store is not where a change is first seen.
