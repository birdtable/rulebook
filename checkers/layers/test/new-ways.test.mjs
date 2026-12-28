import assert from "node:assert/strict";
import { test } from "node:test";
import { one } from "./run.mjs";

const before = { "package.json": "{}" };
const files = { "package.json": '{"dependencies":{"mailer":"1"}}', "src/adapter/mail.ts": null, "src/core/a.ts": null };

test("with no merge base it is not judged", () => {
	assert.equal(one("arch-ports-15", files, { imports: {} }).notJudged.length, 1);
});

test("a manifest or a document without text is not judged", () => {
	assert.equal(one("arch-ports-15", { ...files, "package.json": null }, { before, imports: {} }).notJudged.length, 1);
	const port = { "package.json": "{}", "src/port/mail.ts": null, "docs/architecture.md": null };
	assert.equal(one("arch-ports-15", port, { before }).notJudged.length, 1);
});

test("a library's subpath counts as the library", () => {
	const out = one("arch-ports-15", files, { before, imports: { "src/adapter/mail.ts": ["mailer"], "src/core/a.ts": ["mailer/send"] } });
	assert.deepEqual(out.findings.map((f) => f.path), ["src/core/a.ts"]);
});

test("a tree with no manifest is not judged for new libraries", () => {
	const out = one("arch-ports-15", { "src/port/a.ts": null, "docs/architecture.md": "# a\n" }, { before: { "src/port/a.ts": null }, imports: {} });
	assert.match(out.notJudged.map((n) => n.reason).join("; "), /no manifest/);
});

test("a port-files pattern that matches nothing is named", () => {
	const files = { "package.json": "{}", "src/a.ts": "" };
	const got = one("arch-ports-15", files, { before: files, imports: {} });
	assert.ok(got.notJudged.some((n) => n.reason === "the port-files pattern src/port/** matches nothing"), JSON.stringify(got));
});

test("one manifests pattern that matches is enough, none that matches is named", () => {
	const run = (files) => one("arch-ports-15", files, { before: files, imports: {}, placed: { manifests: ["package.json", "go.mod"], "port-files": ["src/**"] } });
	const some = run({ "package.json": "{}", "src/a.ts": "" });
	assert.ok(!some.notJudged.some((n) => n.reason.includes("go.mod")), JSON.stringify(some));
	assert.ok(some.notes?.some((n) => n.message === "the manifests pattern go.mod matches nothing"), JSON.stringify(some));
	const none = run({ "src/a.ts": "" });
	assert.ok(none.notJudged.some((n) => n.reason === "the manifests pattern go.mod matches nothing"), JSON.stringify(none));
});
