// Runs every entry over its own pair: the bad side is found at its path, the good side gives nothing.
import assert from "node:assert/strict";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { join, relative, sep } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { asRunner } from "../../runner-input.mjs";
import { check as checkInput, ENTRIES } from "../check.mjs";
import { check as judged } from "../check.mjs";
import { asRunner as runnerInput } from "../../runner-input.mjs";

const check = (input) => checkInput(asRunner(input));

const here = fileURLToPath(new URL(".", import.meta.url));
const pairs = JSON.parse(readFileSync(join(here, "pairs.json"), "utf8"));

function read(dir) {
	const files = {};
	if (!existsSync(dir)) return files;
	for (const e of readdirSync(dir, { recursive: true, withFileTypes: true })) {
		if (!e.isFile()) continue;
		const at = join(e.parentPath, e.name);
		files[relative(dir, at).split(sep).join("/")] = readFileSync(at, "utf8");
	}
	return files;
}

// Where each rule's files lie in its pair.
const places = {
	baseline: "duplicates.baseline",
	board: "board.md",
	catalogue: "svc/RULES-CATALOG.md",
	copies: "copies.json",
	doc: "docs/cli.md",
	gate: "Taskfile.yml",
	generators: "generators.json",
	lock: "template.lock",
	managed: "template/managed.txt",
	manifest: "shared.manifest.json",
	packageFile: "package.json",
	questionFile: "template/questions.json",
	record: "record.json",
	routeTree: "src/routeTree.gen.ts",
	shape: "gen/schema.json",
	skip: "skip.txt",
	specLock: "specs.lock",
	template: "template/",
	tokenOutput: "tokens.gen.css",
	tokens: "tokens.json",
	vendored: "vendor.json",
	workflows: ".github/workflows/",
};

// A pair with before/ and after/ is a change against its base. A pair's own places replace the shared ones.
function run(entry, dir, own) {
	const before = existsSync(join(dir, "before")) ? read(join(dir, "before")) : undefined;
	const files = existsSync(join(dir, "after")) ? { ...read(dir), ...read(join(dir, "after")) } : read(dir);
	const options = files["today.txt"] ? { today: files["today.txt"].trim() } : undefined;
	return check({ entries: [{ entry, options, places: { ...places, ...own } }], files, before });
}

for (const { entry, pair, path, places: own } of pairs) {
	const dir = join(here, "pairs", ...pair.split("/"));
	test(`${entry} over ${pair}`, () => {
		assert.deepEqual(run(entry, join(dir, "good"), own), { findings: [], notJudged: [] });
		const { findings, notJudged } = run(entry, join(dir, "bad"), own);
		assert.deepEqual(notJudged, []);
		assert.ok(findings.some((f) => f.path === path), `found at ${findings.map((f) => f.path)}, not at ${path}`);
		for (const f of findings) assert.deepEqual([f.entry, f.line > 0, f.message !== ""], [entry, true, true]);
	});
}

test("every entry has a pair", () => {
	assert.deepEqual([...new Set(pairs.map((p) => p.entry))].sort(), Object.keys(ENTRIES).sort());
});

test("an entry without its input says why", () => {
	const at = { copies: "copies.json" };
	const got = check({
		entries: [{ entry: "arch-shared-5-1", places: at }, { entry: "arch-shared-6", places: at }, { entry: "arch-shared-5-3", places: at }],
		files: { "copies.json": "[{\"path\":\"a\",\"reason\":\"r\",\"until\":\"2099-01-01\"}]" },
	});
	assert.deepEqual(got, {
		findings: [],
		notJudged: [
			{ entry: "arch-shared-6", reason: "the place manifest is not filled" },
			{ entry: "arch-shared-5-3", reason: "there is no merge base" },
		],
	});
});

test("an empty input is not judged, and another shape takes no other entry's findings", () => {
	const places = { manifest: "m.json", questionFile: "q.json", generators: "g.json", workflows: "w/" };
	const got = check({
		entries: ["arch-shared-6", "arch-templates-3", "supply-provenance-4"].map((entry) => ({ entry, places })),
		files: { "m.json": "{}", "q.json": "7", "g.json": "{}" },
	});
	assert.deepEqual([got.findings, got.notJudged.map((n) => n.entry)], [[], ["arch-shared-6", "arch-templates-3", "supply-provenance-4"]]);
});

test("nothing to compare against is not judged", () => {
	const places = { specLock: "lock.json", record: "r.json", skip: "skip", managed: "m", template: "tpl/" };
	const got = check({
		entries: ["web-states-8-1", "web-tokens-2", "arch-templates-4"].map((entry) => ({ entry, places })),
		files: { "lock.json": "{}", "r.json": '{"tokens":{"package":"t","version":"1.0.0"}}', "package-lock.json": '{"packages":{}}', skip: "a", m: "b" },
	});
	assert.deepEqual([got.findings, got.notJudged.length], [[], 3]);
});

test("git diff --quiet compares as --exit-code does", () => {
	const got = check({
		entries: [{ entry: "supply-provenance-4", places: { generators: "g.json", workflows: "w/" } }],
		files: { "g.json": '{"make gen":{}}', "w/ci.yml": "      - run: make gen\n      - run: git diff --quiet\n" },
	});
	assert.deepEqual(got, { findings: [], notJudged: [] });
});

test("a gate file with no jscpd command is not judged", () => {
	const got = check({ entries: [{ entry: "code-duplication-2-1", places }], files: { "Taskfile.yml": "tasks: {}\n" } });
	assert.deepEqual([got.findings, got.notJudged.map((n) => n.entry)], [[], ["code-duplication-2-1"]]);
});

test("a removal date that is not a date is found by both entries", () => {
	const files = { "copies.json": JSON.stringify([{ path: "a.ts", reason: "r", until: "never" }]) };
	for (const entry of ["arch-shared-5-1", "arch-shared-5-2"]) {
		const got = check({ entries: [{ entry, options: { today: "2026-12-28" }, places }], files });
		assert.deepEqual([got.findings.length, got.notJudged], [1, []], `${entry}: ${JSON.stringify(got)}`);
	}
});

test("a moved duplicate baseline and a compare thrown away do not pass", () => {
	const got = check({ entries: [{ entry: "code-duplication-2-2", places }], files: { "duplicates.baseline": "99\n" }, before: { "duplicates.baseline": "99\n" } });
	assert.deepEqual(got.findings, []);
	const moved = check({ entries: [{ entry: "code-duplication-2-2", places: { baseline: "b.baseline" } }], files: { "b.baseline": "99\n" }, before: { "a.baseline": "1\n" } });
	assert.deepEqual(moved.notJudged.map((n) => n.entry), ["code-duplication-2-2"], JSON.stringify(moved));
});

test("a compare whose failure is thrown away is no compare", () => {
	const { pair, places: own } = pairs.find((p) => p.entry === "supply-provenance-4");
	const dir = join(here, "pairs", ...pair.split("/"), "good");
	const good = read(dir);
	const thrown = Object.fromEntries(Object.entries(good).map(([path, text]) => [path, text.replace(/^(.*\bgit (diff|status)\b.*?)$/gm, "$1 || true")]));
	assert.notDeepEqual(thrown, good);
	const got = check({ entries: [{ entry: "supply-provenance-4", places: { ...places, ...own } }], files: thrown });
	assert.ok(got.findings.length, JSON.stringify(got));
});

// What an entry cannot judge is said, not passed.
{
	const run = (entry, places, files, before, options) => judged(runnerInput({ entries: [{ entry, places, options }], files, before }));
	const unjudged = (got, reason) => assert.ok(got.notJudged.some((n) => reason.test(n.reason)), JSON.stringify(got));
	const found = (got, message) => assert.ok(got.findings.some((f) => message.test(f.message)), JSON.stringify(got));
	const j = JSON.stringify;

	test("a moved baseline is told by the ending of its own name, for a bare name and a dotted folder", () => {
		for (const [from, to] of [["gate/duplicates", "gate/baseline"], [".gate/duplicates", ".gate/baseline"]]) {
			unjudged(run("code-duplication-2-2", { baseline: to }, { [to]: "9\n" }, { [from]: "3\n" }), /is not at the merge base/);
		}
	});

	test("a compare whose failure is thrown away is none, and one that keeps it counts", () => {
		const judge = (tail) =>
			run("supply-provenance-4", { generators: "g.json", workflows: "w/" }, { "g.json": j({ gen: ["a"] }), "w/c.yml": `run: |\n  gen\n  git diff --exit-code${tail}\n` });
		for (const tail of [" || exit 0", " || echo changed", " || :;", "; true", " || true"]) assert.equal(judge(tail).findings.length, 1, tail);
		for (const tail of ["", " || exit 1", " || echo changed && exit 1"]) assert.deepEqual(judge(tail), { findings: [], notJudged: [] }, tail);
	});

	test("a today that is no date is not judged", () => {
		const files = { "c.json": j([{ path: "a", until: "2020-01-01" }]) };
		unjudged(run("arch-shared-5-2", { copies: "c.json" }, files, undefined, { today: "12/28/2026" }), /today is not a date/);
	});

	test("a pattern on the skip list is named", () => {
		const places = { managed: "m.txt", skip: "s.txt", template: "t/" };
		unjudged(run("arch-templates-4", places, { "m.txt": "", "s.txt": "a\ndocs/*\n", a: "1", "t/a": "2" }), /docs\/\* is a pattern/);
	});

	test("a nested copy of the token package is held to the record", () => {
		const lock = j({ packages: { "node_modules/t": { version: "1.0.0" }, "node_modules/x/node_modules/t": { version: "2.0.0" } } });
		found(run("web-tokens-2", { record: "r.json" }, { "r.json": j({ tokens: { package: "t", version: "1.0.0" } }), "package-lock.json": lock }), /locks 2\.0\.0/);
	});

	test("a list option of another type is not judged", () => {
		unjudged(run("supply-provenance-3", {}, { "x/a.go": "// Code generated by g 1.0. DO NOT EDIT.\n" }, undefined, { skipped: "vendor" }), /skipped is not a list/);
	});
}

test("code-duplication-2-2: base settings that name another baseline, or can't be read, leave it not judged", () => {
	const row = pairs.find((p) => p.entry === "code-duplication-2-2" && p.pair === "code.duplication.2/2");
	const dir = join(here, "pairs", ...row.pair.split("/"), "good");
	const files = { ...read(dir), ...read(join(dir, "after")) };
	const before = read(join(dir, "before"));
	const named = { ...places, ...row.places };
	const run = (basePlaces, was = before) =>
		judged(runnerInput({ entries: [{ entry: row.entry, places: named, options: row.options, basePlaces }], files, before: was }));
	const unjudged = (got, words) => assert.ok(got.notJudged.some((n) => n.reason.includes(words)), JSON.stringify(got));
	unjudged(run({ ...named, "baseline": "elsewhere/x" }), "name elsewhere/x for baseline");
	unjudged(run(null), "settings at the merge base can't be read");
	// A first adoption: the base holds neither the settings nor the file, and one line says so.
	const was = { ...before };
	for (const path of [named["baseline"]].flat()) delete was[path];
	const got = run({}, was);
	assert.ok(got.notes?.some((n) => n.message.endsWith("nothing to compare with")), JSON.stringify(got));
});
