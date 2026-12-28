# Astro sites

Type: guide. Status: current. As of 2026-12-23.

An Astro site here is a folder of static files. Features that need a server, such as actions and server islands, are left out, since they would bring an adapter and something to run.

With no server, the build is the place to catch mistakes. Content has a schema, so a bad entry fails the build instead of being published. The framework generates the script policy, because a policy that allows any inline script protects very little. Lint covers the two places that can slip past: exempted inline scripts and style blocks.
