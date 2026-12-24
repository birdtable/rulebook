import assert from "node:assert/strict";
import { test } from "node:test";
import { one } from "./run.mjs";

const files = { "src/domains/mail/a.go": null, "src/domains/mail/ports/b.go": null, "src/domains/bill/c.go": null };

test("another domain is reached from the ports folder alone, a Go package by its folder", () => {
	const by = (from) => one("arch-ports-8", files, { imports: { "src/domains/mail/a.go": [], "src/domains/mail/ports/b.go": [], "src/domains/bill/c.go": [], [from]: ["src/domains/bill"] } });
	assert.deepEqual(by("src/domains/mail/ports/b.go").findings, []);
	assert.deepEqual(by("src/domains/mail/a.go").findings.map((f) => f.path), ["src/domains/mail"]);
});

test("with no report it is not judged", () => {
	assert.equal(one("arch-ports-8", files).notJudged.length, 1);
});
