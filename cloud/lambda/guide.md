# AWS Lambda

Type: guide. Status: current. As of 2026-12-23.

A function is small, and there are many of them, so what they share is held in one place.

The role definition is meant to be the whole list of what a function may do. Managed policies are therefore held exclusively, and anything attached from elsewhere is removed or refused.

Middleware and plumbing libraries are each wrapped by one package, so there is one configuration to read and one place to upgrade.

Bundles have a size budget, because a bundle that grows unwatched slows cold starts and creeps toward the platform's package limit.
