# React programs

Type: guide. Status: current. As of 2026-12-23.

Most of this part is about giving each concern one home, because two ways of doing the same thing drift apart.

The router owns navigation, with a committed generated route tree, typed destinations and validated search parameters, since a URL is input from outside. Route files stay thin so that logic remains testable inside its module. Sign-in, unsaved input, errors and focus are handled as part of routing, where a user would otherwise lose their place.

Server data lives in one query cache with one freshness policy, not copied into local state or fetched from effects. Forms use one library, and derived values are computed during render.

Components separate fetching from presentation. Interactive widgets come from one accessible primitive library, because hand-built ones drift from the accessibility contract. Raw HTML and inline styles are closed off.

Lint covers hooks, React and strict accessibility. Specs and stories render through one harness with the same providers as the app, and the network is mocked from server samples. Configuration is declared in a typed schema, so only what is meant to be public reaches the bundle.

The optional test cycle keeps feedback quick by sharing work: the build doubles as a check with a bundle budget, heavy pages are spread across workers and dependencies are pre-bundled.
