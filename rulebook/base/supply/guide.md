# Supply chain and release

Type: guide. Status: current. As of 2026-12-23.

A program ships other people's code and is itself shipped to other people. We follow a dependency from the day it is chosen to the day a release holding it is published.

We take few dependencies and take them deliberately. Each concern has one chosen owner, so two libraries do not quietly grow to do the same job, and each binary declares what it links. Versions are exact and locked, install scripts run only where someone has said why, and check tools run from the pinned install, not from whatever a package runner might fetch under the same name.

What comes from outside is verified before use, and what is copied records where it came from. Scanners look for known advisories and risky code, and licences are checked against one shared list. When a check cannot run, we treat that as a failure to find out, not as a clean result.

Secrets stay out of the repository; configuration points at them. Names that are not to appear in public are kept outside it too.

A version bump is a change of its own, so that when something breaks the cause is plain. Consumers of a shared module move when they are ready, while whoever makes a breaking change fixes the callers they own.

A release is one recipe from a tagged, clean tree on main, after the full gate. The built artifact is started and compared before it is published, and the publishing job runs as little as possible, because it holds the most power. CI tokens and actions are kept narrow and pinned for the same reason.
