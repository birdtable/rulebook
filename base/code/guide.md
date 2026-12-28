# Code health

Type: guide. Status: current. As of 2026-12-23.

Code is read far more often than it is written, and it grows with every change. We want the growth to stay legible without arguing each case in review.

Whatever a tool can settle, a tool settles: formatting, static analysis, naming schemes, dead code. That leaves review for judgement.

For debt that already exists, the usual device is a ratchet. Counts such as duplicated blocks or very complex functions may fall and not rise, so an old code base can adopt the measure today and improve as it goes. Other numbers, such as long functions, hotspots and merge candidates, are only reported. Any single size figure is easy to game, for instance by cutting one function into many tiny helpers, so we read it beside the count of those helpers.

Names are consistent: one spelling for each concept across everything a user or caller sees. Comments explain why, because what the code does is already on the page, and narrated history goes stale. Doc comments matter most on shared interfaces, where the reader works from the contract.

Values that belong to one installation come from configuration, and defaults stay neutral, so the same program works for anyone who runs it.
