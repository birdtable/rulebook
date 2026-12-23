# Tiers and tests

Type: guide. Status: current. As of 2026-12-23.

A project proves its changes by running tests, so most of what we ask is about whether that proof can be believed.

A test owns its world. It brings its own store, folders and ports, inherits nothing from whoever started the run, and leaves the shared machine and the person's browser and database alone. Whatever it reads from the machine is a hidden input that can make it pass on one host only, so those reads are kept in named places.

A test also has to be able to fail. Expected values come from somewhere other than the code under test, and a skip, an empty loop or a run of zero tests does not count as a pass. New and changed tests are checked by machine, including against a deliberate break, because a weak test is the cheapest way to get green.

We prefer the real thing to a stand-in: the real engine for stores we own, the real program against a fake account where one exists, and recorded bytes where none does. Mocking our own code only copies the implementation into the test. Journeys drive the built product as a user would. They are the dearest tests, so each one names the risk a cheaper test cannot see.

Running everything, uncached, is the default while it fits the push budget. Selection is something a project turns on when it has to. A missed dependency is its one failure mode, so the selector errs towards running more, says what it skipped, and is checked against full runs.

A flaky result is quarantined with a ticket and an expiry instead of rerun until it passes. Time budgets rest on measured floors, since a suite can otherwise grow to hours unnoticed. Parsers of outside input get fuzz targets, and output that people read gets golden files. Slow deep runs, such as long fuzzing, can wait for demand, so that they do not hold up a push or a release.

When each check runs is the business of the gates guide.
