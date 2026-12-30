import assert from "node:assert/strict";
import { test } from "node:test";
import { one, places } from "./run.mjs";

const files = {
	"src/shell/compose.ts": null,
	"src/shell/router.ts": null,
	"src/shell/frame.ts": null,
	"src/modules/mail/manifest.ts": null,
	"src/modules/mail/pages/inbox.ts": null,
	"graph.json": '{"modules":["mail"]}',
};
const imports = {
	"src/shell/compose.ts": ["src/modules/mail/manifest.ts"],
	"src/shell/router.ts": ["src/modules/mail/pages/inbox.ts"],
	"src/shell/frame.ts": [],
	"src/modules/mail/manifest.ts": [],
	"src/modules/mail/pages/inbox.ts": [],
};

test("a page is reached from the router and from nowhere else in the shell", () => {
	assert.deepEqual(one("arch-ports-13", files, { imports }), { findings: [], notJudged: [] });
	const out = one("arch-ports-13", files, { imports: { ...imports, "src/shell/frame.ts": ["src/modules/mail/pages/inbox.ts"] } });
	assert.deepEqual(out.findings.map((f) => f.path), ["src/shell/frame.ts"]);
});

test("a graph file without text is not judged", () => {
	assert.equal(one("arch-ports-13", { ...files, "graph.json": null }, { imports }).notJudged.length, 1);
});

test("a report without the composition file is not judged and finds nothing", () => {
	const { "src/shell/compose.ts": _, ...short } = imports;
	const out = one("arch-ports-13", files, { imports: short, placed: places });
	assert.deepEqual([out.findings.length, out.notJudged.length], [0, 1]);
});

test("an app shell that holds no file is not judged", () => {
	const out = one("arch-ports-13", files, { imports, placed: { ...places, "app-shell": ["src/moved/**"] } });
	assert.match(out.notJudged.map((n) => n.reason).join("; "), /app shell/);
});
