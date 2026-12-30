// Runs every entry over its own pair: the bad side is found at its path, the good side gives nothing.
import assert from "node:assert/strict";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { join, relative, sep } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { asRunner } from "../../runner-input.mjs";
import { check as checkInput, ENTRIES } from "../check.mjs";

const check = (input) => checkInput(asRunner(input));

import { asRunner as runnerInput } from "../../runner-input.mjs";
import { check as asBuilt } from "../check.mjs";
const here = fileURLToPath(new URL(".", import.meta.url));
const pairs = JSON.parse(readFileSync(join(here, "pairs.json"), "utf8"));

const own = (files, path) => Object.hasOwn(files, path);

function read(dir) {
	const files = {};
	if (!existsSync(dir)) return files;
	for (const e of readdirSync(dir, { recursive: true, withFileTypes: true })) {
		if (!e.isFile()) continue;
		const at = join(e.parentPath ?? e.path, e.name);
		files[relative(dir, at).split(sep).join("/")] = readFileSync(at, "utf8");
	}
	return files;
}

const places = {
	tickets: "docs/register.md",
	"docs-folder": "docs/**",
	"docs-index": "docs/index.md",
	decisions: ["decisions/**", "decisions.md"],
	"rule-list": "rules.txt",
	"install-guides": "docs/install.md",
	"project-list": "projects.json",
	"profile-headings": "profile-headings.json",
	profiles: "profiles/**",
	"filler-list": "filler.json",
	"jargon-list": "jargon.json",
	howto: "docs/howto/**",
	"readme-kinds": "readme-kinds.json",
};

// A pair with before/ and after/ is a change against its base.
function run(entry, dir) {
	const before = existsSync(join(dir, "before")) ? read(join(dir, "before")) : undefined;
	const files = before ? read(join(dir, "after")) : read(dir);
	// Only the product pair has a file of kinds; the others take the defaults.
	const set = own(files, "readme-kinds.json") ? { ...places } : { ...places, "readme-kinds": undefined };
	// The shared places name both forms of the decisions; a pair holds one.
	const held = [...Object.keys(before ?? {}), ...Object.keys(files)];
	set.decisions = places.decisions.filter((d) => held.some((p) => p === d || (d.endsWith("/**") && p.startsWith(d.slice(0, -2)))));
	if (!set.decisions.length) set.decisions = places.decisions;
	// A pair with no how-to names its README as the one.
	if (!held.some((p) => p.startsWith("docs/howto/"))) set.howto = "README.md";
	return check({ entries: [{ entry, places: set }], files, before });
}

for (const { entry, pair, path } of pairs) {
	const dir = join(here, "pairs", ...pair.split("/"));
	test(`${entry} over ${pair}`, () => {
		assert.deepEqual(run(entry, join(dir, "good")), { findings: [], notJudged: [] });
		const { findings, notJudged } = run(entry, join(dir, "bad"));
		assert.deepEqual(notJudged, []);
		assert.ok(findings.some((f) => f.path === path), `found at ${findings.map((f) => f.path)}, not at ${path}`);
		for (const f of findings) assert.deepEqual([f.entry, f.line > 0, f.message !== ""], [entry, true, true]);
	});
}

test("every entry has a pair", () => {
	assert.deepEqual([...new Set(pairs.map((p) => p.entry))].sort(), Object.keys(ENTRIES).sort());
});

test("an entry without its input says why", () => {
	const got = check({
		entries: [{ entry: "agents-tickets-8-twice", places: { tickets: "t.md" } }, { entry: "docs-voice-2-filler" }],
		files: {},
	});
	assert.deepEqual(got, {
		findings: [],
		notJudged: [
			{ entry: "agents-tickets-8-twice", reason: "t.md is not there" },
			{ entry: "docs-voice-2-filler", reason: "the place filler-list is not filled" },
		],
	});
});

test("no merge base is not judged", () => {
	const entries = [{ entry: "docs-freshness-5-edited", places: { decisions: "d/**" } }];
	assert.equal(check({ entries, files: {} }).notJudged.length, 1);
	assert.deepEqual(check({ entries, files: { "d/1.md": "Status: accepted.\n" }, before: {} }), { findings: [], notJudged: [], notes: [{ entry: "docs-freshness-5-edited", message: "d/1.md is not at the merge base: nothing to compare with" }] });
});

const paths = (entry, places, files, before) => check({ entries: [{ entry, places }], files, before }).findings.map((f) => f.path);

test("a decision with front matter is held", () => {
	const at = { decisions: "d/**" };
	const record = (words) => ({ "d/1.md": `---\nstatus: accepted\n---\n\n# D-1\n\n${words}\n` });
	assert.deepEqual(paths("docs-freshness-5-edited", at, record("Now."), record("Before.")), ["d/1.md"]);
});

test("a date in a status line moves only with the words", () => {
	const at = { "docs-folder": "docs/**" };
	const doc = (date) => ({ "docs/a.md": `# A\n\nStatus: current. Type: note. As of ${date}.\n\nWords.\n` });
	assert.deepEqual(paths("docs-freshness-3-date-only", at, doc("2026-04-01"), doc("2026-03-02")), ["docs/a.md"]);
});

test("a listed term of two words is found", () => {
	const at = { "jargon-list": "j.json", howto: "h/**" };
	assert.deepEqual(paths("docs-glossary-4-jargon", at, { "j.json": '["dead letter"]', "README.md": "A dead letter waits.\n" }), ["README.md"]);
});

test("each version a workspace locks is right", () => {
	const entry = (v) => `      zod:\n        specifier: ${v}\n        version: ${v}\n`;
	const files = { "pnpm-lock.yaml": `importers:\n  a:\n    dependencies:\n${entry("3.2.0")}  b:\n    dependencies:\n${entry("4.1.0")}`, "README.md": "zod 3.2.0 and zod 4.1.0.\n" };
	assert.deepEqual(paths("docs-links-3-version", {}, files), []);
});

test("no input is not judged, never green", () => {
	const all = Object.keys(ENTRIES).map((entry) => ({ entry, places }));
	const got = check({ entries: all, files: {}, before: {} });
	assert.deepEqual(got.findings, []);
	assert.deepEqual(got.notJudged.map((n) => n.entry), Object.keys(ENTRIES));
});

test("a second value of a place taken once is refused", () => {
	const got = check({ entries: [{ entry: "agents-tickets-8-twice", places: { tickets: ["a.md", "b.md"] } }], files: {} });
	assert.deepEqual(got.notJudged, [{ entry: "agents-tickets-8-twice", reason: "the place tickets names a.md and b.md, not one" }]);
});

test("a list of the wrong shape costs its own entry alone", () => {
	const entries = [{ entry: "docs-voice-2-filler", places: { "filler-list": "f.json" } }, { entry: "docs-voice-1-dash" }];
	const got = check({ entries, files: { "f.json": "{}", "a.md": "A \u2014 b.\n" } });
	assert.deepEqual(got.notJudged, [{ entry: "docs-voice-2-filler", reason: "f.json is not a list of words" }]);
	assert.deepEqual(got.findings.map((f) => f.path), ["a.md"]);
});

test("a finding names the line of its record", () => {
	const at = { "project-list": "p.json", profiles: "profiles/**" };
	const got = check({ entries: [{ entry: "docs-samples-5-page", places: at }], files: { "p.json": '[\n  "shop",\n  "depot"\n]\n', "profiles/shop.md": "# Shop\n" } });
	assert.deepEqual(got.findings.map((f) => [f.path, f.line]), [["p.json", 3]]);
});

test("a list that is not JSON is not judged", () => {
	const got = check({ entries: [{ entry: "docs-voice-2-filler", places: { "filler-list": "f.json" } }], files: { "f.json": "- very\n", "a.md": "Very.\n" } });
	assert.deepEqual(got.notJudged, [{ entry: "docs-voice-2-filler", reason: "f.json is not JSON" }]);
});

test("a link that leaves the project is not read as a file of it", () => {
	const entry = "docs-freshness-3-back-link";
	const files = { "docs/a.md": "> Superseded 2026-12-23 by [the readme](../../README.md).\n", "README.md": "Takes over from [a](docs/a.md).\n" };
	const { findings } = check({ entries: [{ entry, places }], files });
	assert.deepEqual(findings.map((f) => [f.path, f.message]), [["docs/a.md", "../../README.md does not link back"]]);
});

const judged = (entry, places, files, before) => check({ entries: [{ entry, places }], files, before });

test("an accepted status is read however it is written, or the decision is not judged", () => {
	const at = { decisions: "d/**" };
	const edited = (head) => judged("docs-freshness-5-edited", at, { "d/1.md": `${head}\n\nNow.\n` }, { "d/1.md": `${head}\n\nBefore.\n` });
	for (const head of ["Status: accepted", '---\nstatus: "accepted"\n---', "---\r\nstatus: accepted\r\n---\r"]) {
		assert.equal(edited(head).findings.length, 1, head);
	}
	for (const head of ["## Status\n\nAccepted", "**Status:** Accepted."]) assert.match(edited(head).notJudged[0].reason, /d\/1\.md/, head);
});

test("a decision moved to another folder is not judged", () => {
	const got = judged("docs-freshness-5-edited", { decisions: "adr/**" }, { "adr/a.md": "Status: accepted.\nNow.\n" }, { "d/a.md": "Status: accepted.\nBefore.\n" });
	assert.deepEqual(got.notJudged.map((n) => n.reason), ["adr/a.md is not at the merge base"]);
});

test("a row of the register that cannot be read, or has an unknown status, is said", () => {
	const at = { tickets: "t.md" };
	const got = judged("agents-tickets-8-no-link", at, { "t.md": "| AB-1 | wip | |\n| [AB-2](x) | open | |\n| `AB-3` | Open | |\n" });
	assert.deepEqual(got.notJudged.map((n) => /line (\d)/.exec(n.reason)[1]).sort(), ["1", "2"]);
	assert.deepEqual(got.findings.map((f) => f.line), [3]);
});

test("a supersession of a record known by its file is held", () => {
	const at = { decisions: "d/**" };
	const got = judged("docs-freshness-5-unmarked", at, { "d/1.md": "# D-1\n", "d/use-a.md": "# A\n", "d/use-b.md": "Supersedes use-a.\nSupersedes old-one.\n" });
	assert.deepEqual(got.findings.map((f) => f.path), ["d/use-b.md"]);
	assert.match(got.notJudged[0].reason, /old-one/);
});

test("a how-to pattern that matches nothing is named", () => {
	const at = { "jargon-list": "j.json", howto: "guides/**" };
	const got = judged("docs-glossary-4-jargon", at, { "j.json": '["saga"]', "README.md": "Words.\n" });
	assert.match(got.notJudged[0].reason, /guides\/\*\*/);
});

test("a renamed doc with only its date moved is red", () => {
	const doc = (date) => `# A\n\nStatus: current. As of ${date}\n\nWords.\n`;
	const got = judged("docs-freshness-3-date-only", { "docs-folder": "docs/**" }, { "docs/b.md": doc("2026-04-01") }, { "docs/a.md": doc("2026-03-02") });
	assert.deepEqual(got.findings.map((f) => f.path), ["docs/b.md"]);
});

test("an empty list of parts or a pnpm lock in no known form is said", () => {
	const empty = check({ entries: [{ entry: "docs-samples-2-folder", options: { readmeKinds: { folder: [] } } }], files: { "a/README.md": "# A\n" } });
	assert.equal(empty.notJudged.length, 1);
	const files = { "pnpm-lock.yaml": "dependencies:\n  zod: 3.2.0\n", "go.mod": "require example.test/m v1.0.0\n", "README.md": "zod 1.0.0\n" };
	assert.match(judged("docs-links-3-version", {}, files).notJudged[0].reason, /pnpm-lock/);
});

test("docs-freshness-5-edited: base settings that name another decisions, or can't be read, leave it not judged", () => {
	const row = pairs.find((p) => p.entry === "docs-freshness-5-edited" && p.pair === "docs.freshness.5/1");
	const dir = join(here, "pairs", ...row.pair.split("/"), "good");
	const files = { ...read(dir), ...read(join(dir, "after")) };
	const before = read(join(dir, "before"));
	const named = { ...places, ...row.places };
	const run = (basePlaces, was = before) =>
		asBuilt(runnerInput({ entries: [{ entry: row.entry, places: named, options: row.options, basePlaces }], files, before: was }));
	const unjudged = (got, words) => assert.ok(got.notJudged.some((n) => n.reason.includes(words)), JSON.stringify(got));
	unjudged(run({ ...named, "decisions": "elsewhere/x" }), "name elsewhere/x for decisions");
	unjudged(run(null), "settings at the merge base can't be read");
});

test("a built or installed path and a changelog are not held to the tree", () => {
	const files = { "README.md": "Run `dist/cli.js`, see `node_modules/x/index.js`, then `src/gone.ts`.\n", "CHANGELOG.md": "Moved `src/old.ts`.\n" };
	assert.deepEqual(paths("docs-links-3-path", {}, files), ["README.md"]);
	assert.deepEqual(paths("docs-links-3-version", {}, { "pnpm-lock.yaml": "packages:\n  zod@4.1.0:\n", "CHANGELOG.md": "zod 3.2.0 was added.\n" }), []);
});

test("a contrast with its own clause is not the not-X-but-Y form", () => {
	const said = (line) => paths("docs-voice-2-not-but", {}, { "a.md": `${line}\n` });
	for (const line of ["The file is not tracked, but it is ignored.", "The key is not set, but the run is green.", "This is not new, but we keep it."]) assert.deepEqual(said(line), [], line);
	for (const line of ["It is not a bug, but a feature.", "The cache is not a store but a copy.", "It is not a bug, but the feature."]) assert.deepEqual(said(line), ["a.md"], line);
});

test("a product README is held to the rule's parts in their order", () => {
	const parts = ["What it is", "Install", "Getting started", "Commands", "Limits", "Where things live", "Documentation", "Contributing"];
	const files = (list) => ({ "cmd/shop/main.go": "package main\n", "README.md": `# Shop\n\n${list.map((p) => `## ${p}\n\nText.\n`).join("\n")}` });
	assert.deepEqual(paths("docs-samples-2-product-order", {}, files(parts)), []);
	assert.deepEqual(paths("docs-samples-2-product-order", {}, files(parts.filter((p) => p !== "Getting started"))), ["README.md"]);
	// A project's own list, read from its place, replaces the default.
	const short = { ...files(["What it is", "Use"]), "kinds.json": '{"product":["What it is","Use"]}\n' };
	assert.deepEqual(paths("docs-samples-2-product-order", { "readme-kinds": "kinds.json" }, short), []);
	assert.deepEqual(paths("docs-samples-2-product-order", {}, short), ["README.md"]);
});
