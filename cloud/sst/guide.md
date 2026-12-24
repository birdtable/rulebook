# SST

Type: guide. Status: current. As of 2026-12-23.

Infrastructure is written through shared constructs rather than raw cloud resources. The constructs carry the grants, logging, retention, naming and alarms, so a service cannot quietly miss one, and log formats and stage names do not drift between functions. Infrastructure code stays clear of application source, so a deploy does not run or depend on application internals.

Deploys are meant to be repeatable and hard to get destructively wrong. The tool is pinned exactly, preferably at one version together with the shared components, and nothing on the main branch points at a local path. Deploys pass through one guard, because replacing a stateful resource is a deletion under another name.

Identity, IAM and DNS resources that were imported into a stack existed before it and others depend on them, so removing the stack leaves them in place.
