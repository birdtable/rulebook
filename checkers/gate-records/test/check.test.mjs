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
	for (const e of readdirSync(dir, { recursive: true, withFileTypes: true })) {
		if (!e.isFile()) continue;
		const at = join(e.parentPath, e.name);
		files[relative(dir, at).split(sep).join("/")] = readFileSync(at, "utf8");
	}
	return files;
}

// A pair with before/ and after/ is a change against its base.
function run({ entry, places, options }, dir) {
	const change = existsSync(join(dir, "after"));
	const files = read(change ? join(dir, "after") : dir);
	const before = change ? read(join(dir, "before")) : undefined;
	return check({ entries: [{ entry, places, options }], files, before });
}

for (const one of pairs) {
	const dir = join(here, "pairs", ...one.pair.split("/"));
	test(`${one.entry} over ${one.pair}`, () => {
		assert.deepEqual(run(one, join(dir, "good")), { findings: [], notJudged: [] });
		const { findings, notJudged } = run(one, join(dir, "bad"));
		assert.deepEqual(notJudged, []);
		assert.ok(findings.some((f) => f.path === one.path), `found at ${findings.map((f) => f.path)}, not at ${one.path}`);
		for (const f of findings) assert.deepEqual([f.entry, f.line > 0, f.message !== ""], [one.entry, true, true]);
	});
}

test("every entry has a pair or a case of its own", () => {
	const covered = new Set([...pairs.map((p) => p.entry), ...CASES]);
	assert.deepEqual([...covered].sort(), Object.keys(ENTRIES).sort());
});

// The drafted pair of exit-fields is a Go comment, which takes a parser: the allow-file half is planted here.
const CASES = ["exit-fields"];

const one = (entry, files, places, before, options) => check({ entries: [{ entry, places, options }], files, before });

test("a registry row is held to each of its fields, and what cannot be told is not judged", () => {
	const row = { id: "a.b.1", status: "active", check: "c", tier: "commit", budget_s: 5, plant: "p", control: "q", refusal: "r", two_sided: true, level: "gate", other_plant: "s" };
	const got = (entry, rows) => {
		const done = one(entry, { "r.json": JSON.stringify({ rules: rows }, null, 2) }, { registry: "r.json" });
		return [done.findings.length, done.notJudged.length];
	};
	const without = (...keys) => Object.fromEntries(Object.entries(row).filter(([key]) => !keys.includes(key)));
	for (const entry of ["registry-check", "registry-tier", "registry-plants", "registry-sides"]) {
		assert.deepEqual(got(entry, [row]), [0, 0], entry);
		assert.deepEqual(got(entry, []), [0, 1], entry);
		assert.deepEqual(got(entry, [without("id")]), [0, 1], entry);
	}
	assert.deepEqual(got("registry-check", [{ ...without("check"), instruction: true }, { ...without("check"), status: "proposed" }]), [0, 0]);
	assert.deepEqual(got("registry-check", [{ ...without("check"), instruction: "no" }]), [1, 0]);
	assert.deepEqual(got("registry-check", [without("status", "check")]), [0, 1]);
	for (const bad of [without("tier"), { ...row, budget_s: 0 }, { ...row, budget_s: "5" }]) assert.deepEqual(got("registry-tier", [bad]), [1, 0]);
	// A retired row, and an instruction no check runs, are in no tier.
	assert.deepEqual(got("registry-tier", [{ ...without("tier"), status: "retired" }, { ...without("tier", "check"), instruction: true }]), [0, 0]);
	assert.deepEqual(got("registry-tier", [{ ...without("tier"), instruction: true }]), [1, 0]);
	assert.deepEqual(got("registry-tier", [without("tier", "status")]), [0, 1]);
	for (const key of ["plant", "control", "refusal"]) assert.deepEqual(got("registry-plants", [without(key)]), [1, 0], key);
	assert.deepEqual(got("registry-plants", [without("check", "plant")]), [0, 0]);
	assert.deepEqual(got("registry-sides", [without("plant")]), [1, 0]);
	assert.deepEqual(got("registry-sides", [{ ...without("other_plant"), level: "review" }, without("other_plant", "two_sided")]), [0, 0]);
	assert.deepEqual(got("registry-sides", [without("other_plant", "level")]), [0, 1]);
});

test("exit-fields finds an allow row with no owner and passes a whole one", () => {
	const row = { entry: "a.go:os.Remove", reason: "it removes its own file", exit: "docs/a.md", expires: "2027-06-30" };
	const got = (rows) => one("exit-fields", { "calls.json": JSON.stringify({ allow: rows }, null, 2) }, { allow: "calls.json" });
	assert.deepEqual(got([row]).findings.map((f) => [f.path, f.line]), [["calls.json", 4]]);
	assert.deepEqual(got([{ ...row, owner: "web-team" }]).findings, []);
});

const exempt = (path) => JSON.stringify({ exemptions: [{ id: "a", rule: "r", path }] });
const places = { exemptions: "e.json", changes: "c.json", budgets: "b.json", ceilings: "s.json" };
const against = (entry, path, now, was) => one(entry, { [path]: now }, places, { [path]: was });

test("an exemption narrowed to less than it held passes both entries, and a path that climbs does not", () => {
	for (const entry of ["new-exemption", "widened-exemption"]) {
		const { notes, ...narrowed } = against(entry, "e.json", exempt("src/client.ts"), exempt("src/"));
		assert.deepEqual(narrowed, { findings: [], notJudged: [] });
		assert.equal(against(entry, "e.json", exempt("src/a/../x"), exempt("src/a/")).findings.length, 1);
	}
});

test("a budget or a ceiling that is taken out is found", () => {
	const budgets = (rows) => JSON.stringify({ budgets: rows });
	const row = { id: "t", limit: 10, cpu_limit: 5, floor: 8, floor_by: "a run" };
	const { cpu_limit, ...less } = row;
	for (const now of [[less], []]) {
		assert.equal(against("budget-raise", "b.json", budgets(now), budgets([row])).findings.length, 1);
	}
	const shared = (rows) => JSON.stringify({ shared: rows });
	const got = against("shared-ceiling-raise", "s.json", shared([]), shared([{ path: "pkg/", max_files: 2 }]));
	assert.equal(got.findings.length, 1);
});

test("an entry with no merge base, an unfilled place or a form not read is not judged", () => {
	const places = { exemptions: "e.json", changes: "c.json", watch: "w.json" };
	const got = check({
		entries: [{ entry: "new-exemption", places }, { entry: "null-metric", places }, { entry: "parked-fields", places }],
		files: { "w.json": "watch: []\n" },
	});
	assert.deepEqual(got, {
		findings: [],
		notJudged: [
			{ entry: "new-exemption", reason: "there is no merge base" },
			{ entry: "null-metric", reason: "metrics is not filled" },
			{ entry: "parked-fields", reason: "w.json is not JSON" },
		],
	});
});

// What an entry cannot judge is said, not passed.
{
	const run = (entry, places, files, before, options) => judged(runnerInput({ entries: [{ entry, places, options }], files, before }));
	const unjudged = (got, reason) => assert.ok(got.notJudged.some((n) => reason.test(n.reason)), JSON.stringify(got));
	const found = (got, message) => assert.ok(got.findings.some((f) => message.test(f.message)), JSON.stringify(got));
	const j = JSON.stringify;

	const places = { exemptions: "e.json", changes: "c.json", budgets: "b.json", ceilings: "s.json" };
	const budget = (...rows) => j({ budgets: rows });
	const row = { id: "t", limit: 8, floor: 8, floor_by: "a run" };
	const ceiling = (path) => j({ shared: [{ path, max_files: 0 }] });
	const exempt = j({ exemptions: [{ id: "a", rule: "r", path: "src/a.ts" }] });
	const none = j({ changes: [] });

	test("a list that moved is not compared with nothing", () => {
		const moved = (entry, key, files, before) => unjudged(run(entry, { ...places, [key]: "new.json" }, files, before), /^new\.json is not at the merge base$/);
		moved("budget-raise", "budgets", { "new.json": budget({ ...row, limit: 20 }) }, { "b.json": budget(row) });
		moved("shared-ceiling-raise", "ceilings", { "new.json": ceiling("shared") }, { "s.json": ceiling("shared") });
		moved("new-exemption", "changes", { "e.json": exempt, "new.json": none }, { "e.json": exempt, "c.json": none });
		moved("widened-exemption", "exemptions", { "new.json": exempt }, { "e.json": exempt });
	});

	test("a floor that is taken away lets no limit rise", () => {
		const got = run("budget-raise", places, { "b.json": budget({ id: "t", limit: 20, floor: "unmeasured" }) }, { "b.json": budget(row) });
		found(got, /rose from 8 to 20/);
	});

	test("two budget rows with one id are not judged", () => {
		unjudged(run("budget-raise", places, { "b.json": budget(row, { ...row, limit: 20 }) }, { "b.json": budget(row) }), /two rows with one id/);
	});

	test("an unmeasured budget beside a measured one is named", () => {
		unjudged(run("budget-margin", places, { "b.json": budget(row, { id: "u", limit: 1, floor: "unmeasured" }) }, undefined, { margin: 2 }), /^u has no measured floor$/);
	});

	test("a ceiling's folder is read however it is written, and one that holds nothing is named", () => {
		found(run("shared-over-ceiling", places, { "s.json": ceiling("./shared/"), "shared/a.ts": "" }), /1 files, ceiling 0/);
		unjudged(run("shared-over-ceiling", places, { "s.json": ceiling("common"), "shared/a.ts": "" }), /common names no tracked file/);
	});
}

test("widened-exemption: base settings that name another exemptions, or can't be read, leave it not judged", () => {
	const row = pairs.find((p) => p.entry === "widened-exemption" && p.pair === "gates.exemptions.6/2");
	const dir = join(here, "pairs", ...row.pair.split("/"), "good");
	const files = { ...read(dir), ...read(join(dir, "after")) };
	const before = read(join(dir, "before"));
	const named = { ...row.places };
	const run = (basePlaces, was = before) =>
		judged(runnerInput({ entries: [{ entry: row.entry, places: named, options: row.options, basePlaces }], files, before: was }));
	const unjudged = (got, words) => assert.ok(got.notJudged.some((n) => n.reason.includes(words)), JSON.stringify(got));
	unjudged(run({ ...named, "exemptions": "elsewhere/x" }), "name elsewhere/x for exemptions");
	unjudged(run(null), "settings at the merge base can't be read");
	// A first adoption: the base holds neither the settings nor the file, and one line says so.
	const was = { ...before };
	for (const path of [named["exemptions"]].flat()) delete was[path];
	const got = run({}, was);
	assert.ok(got.notes?.some((n) => n.message.endsWith("nothing to compare with")), JSON.stringify(got));
});

// The entries over a project's registry of its rules and over its packs. `text` is what a row is planted in.
const text = (value) => (typeof value === "string" ? value : JSON.stringify(value, null, 2));
const said = (entry, files, places, before) => {
	const made = (tree) => tree && Object.fromEntries(Object.entries(tree).map(([path, value]) => [path, text(value)]));
	const got = one(entry, made(files), places, made(before));
	return [got.findings.map((f) => f.message), got.notJudged.map((n) => n.reason)];
};
const gives = (got, ...words) => {
	assert.deepEqual(got[1], []);
	assert.equal(got[0].length, words.length, got[0].join("\n"));
	for (const [i, word] of words.entries()) assert.ok(got[0][i].includes(word), `${got[0][i]} lacks ${word}`);
};

test("registry-links finds a doubled id, a missing file and an unknown cited id, and passes what it cannot tell", () => {
	const run = (rules, extra = {}) => said("registry-links", { "r.json": { rules }, "docs/a.md": "", "plants/a.ts": "", ...extra }, { registry: "r.json" });
	gives(run([{ id: "a.b.1" }, { id: "a.b.1" }]), "this id stands twice");
	gives(run([{ id: "a.b.1", note: "read `docs/gone.md`" }]), "docs/gone.md, which is not a tracked file");
	gives(run([{ id: "a.b.1", control: "plants/gone.ts" }]), "plants/gone.ts, which is not a tracked file");
	gives(run([{ id: "a.b.1", zero_by: "a.c.2" }]), "a.c.2, which is no row");
	// A symbol, a module path, a route, a folder the tree does not hold and an ending no file has are not told to be files.
	gives(run([{ id: "a.b.1", note: "`os/exec.Command`, `crypto/sha256.New`, `gopkg.in/yaml.v3`, `/api/v1/`, `docs/exec.Command`, `gone/a.md`" }]));
	// A command, a tool's entry, a package, a folder that is there, a version and another family's words.
	gives(run([{ id: "a.b.1", check: "gate-records/registry-check", note: "`go test ./...`, `@acme/ui`, `docs/`, `docs/a.md#top`, v1.2.3, z.y.9 and `plants/a.b.7.json`" }], { "plants/a.b.7.json": "" }));
});

test("a registry row is held to its fields, its one owner, its message and its rung", () => {
	const row = { id: "a.b.1", status: "active", check: "c", zero_by: "z", prevents: "p", plant: "q", owner: "web", home: "h", fix: "f", rung: "review" };
	const without = (...keys) => Object.fromEntries(Object.entries(row).filter(([key]) => !keys.includes(key)));
	const run = (entry, rows) => said(entry, { "r.json": { rules: rows } }, { registry: "r.json" });
	for (const [key, word] of [["status", "a status"], ["zero_by", "zero_by"], ["prevents", "prevents"]]) gives(run("registry-row", [without(key)]), word);
	gives(run("registry-row", [{ ...without("check", "plant"), status: "proposed" }]), "a check, or the mark that it is an instruction, a fixture");
	// registry-check's and registry-plants' own findings are not said twice.
	gives(run("registry-row", [without("plant")]));
	gives(run("registry-row", [{ ...without("check", "plant"), instruction: true }, { id: "a.b.2", status: "retired" }]));
	gives(run("registry-owner", [without("owner")]), "no owner");
	gives(run("registry-owner", [{ ...row, card: "cards/x.md" }]), "more than one owner");
	gives(run("registry-owner", [row, { id: "a.b.2", status: "retired" }]));
	gives(run("registry-message", [without("home")]), "add its home");
	gives(run("registry-message", [without("fix")]), "add its fix");
	gives(run("registry-message", [without("check", "home", "fix")]));
	const rung = (now, was, changes = []) =>
		said("registry-rung", { "r.json": { rules: [now] }, "c.json": { changes } }, { registry: "r.json", changes: "c.json" }, { "r.json": { rules: [was] }, "c.json": { changes: [] } });
	gives(rung({ ...row, rung: "warn" }, { ...row, rung: "warn" }), "its rung is one of");
	gives(rung(without("rung"), without("rung")), "its rung is one of");
	gives(rung({ ...row, rung: "zero" }, row), "moved from review to zero");
	gives(rung({ ...row, rung: "zero" }, row, [{ moves: "a.b.1", to: "enforced" }]), "moved from review to zero");
	gives(rung({ ...row, rung: "zero" }, row, [{ moves: "a.b.1", to: "zero" }]));
	gives(rung(row, without("rung")));
});

test("a pack is held to its closed form, its own ids and its exemptions", () => {
	const good = { id: "w.a.1", level: "gate", check: "c", plant: "p", narrows: [{ id: "a.b.1", reason: "r" }] };
	const run = (entry, pack) => said(entry, { "r.json": { rules: [{ id: "a.b.1" }] }, "p.json": pack }, { registry: "r.json", packs: ["p.json"] });
	const pack = (row, exemptions) => ({ pack: "web", rows: [row], ...(exemptions ? { exemptions } : {}) });
	gives(run("registry-packs", pack({ ...good, id: "a.b.1" })), "never edits a base row");
	gives(run("registry-packs", pack(good, [{ rule: "a.b.1", reason: "r" }])), "needs a kind");
	gives(run("registry-packs", pack(good, [{ kind: "demo", rule: "a.b.1" }])), "a reason of one line");
	gives(run("registry-packs", pack(good, [{ kind: "demo", rule: "a.b.1", reason: "one\ntwo" }])), "a reason of one line");
	gives(run("registry-packs", pack(good, [{ kind: "demo", rule: "a.b.1", reason: "r" }])));
	gives(run("registry-pack-form", pack(good, [{ kind: "demo", rule: "a.b.1", reason: "costs ${more}" }])));
	gives(run("registry-pack-form", pack({ ...good, when: "x" })), "no field when");
	gives(run("registry-pack-form", { ...pack(good), extends: "base" }), "no field extends");
	gives(run("registry-pack-form", pack({ ...good, check: "${tool}" })), "holds an expression");
	for (const key of ["level", "check", "plant"]) gives(run("registry-pack-form", pack({ ...good, [key]: undefined })), key);
	gives(run("registry-pack-form", pack({ ...good, narrows: [{ id: "a.b.1" }] })), "with no reason");
	gives(run("registry-pack-form", pack({ ...good, narrows: [{ id: "a.b.9", reason: "r" }] })), "which is no base row");
	gives(run("registry-pack-form", pack({ ...good, narrows: "a.b.1" })), "a list of base rows");
});

test("a direct requirement is held to a pack with plants", () => {
	const gomod = 'module x\n\nrequire (\n\texample.com/web v1.0.0\n\texample.com/deep v1.0.0 // indirect\n)\n';
	const run = (allow, rows = [{ plant: "p" }]) =>
		said("framework-packs", { "go.mod": gomod, "m.json": { allow }, "p.json": { pack: "web", rows } }, { manifests: ["go.mod"], moduleAllow: "m.json", packs: ["p.json"] });
	const allow = { module: "example.com/web", pack: "web" };
	gives(run([allow]));
	gives(run([]), "names no pack");
	gives(run([{ module: "example.com/web" }]), "names no pack");
	gives(run([{ ...allow, pack: "mobile" }]), "the pack mobile is not there");
	gives(run([allow], [{ id: "w.a.1" }]), "holds no plants");
});

test("a rule switched off with no comment beside it is found in each config form", () => {
	const run = (path, config) => said("lint-off-reason", { [path]: config }, { lintConfigs: [path] });
	const flat = (rules) => `export default [{ files: ["**/*.ts"], rules: {\n${rules}\n} }];\n`;
	gives(run("eslint.config.mjs", flat('"a/b": "off",')), "a/b is switched off");
	gives(run("eslint.config.mjs", flat("eqeqeq: 0,")), "eqeqeq is switched off");
	gives(run("eslint.config.mjs", flat('"a": ["off", { x: 1 }],')), "a is switched off");
	gives(run("eslint.config.mjs", flat("// why\n\"a\": \"off\",\n\"b\": \"off\",")), "b is switched off");
	gives(run("eslint.config.mjs", flat('"a": "error", // about a\n"b": "off",')), "b is switched off");
	gives(run("eslint.config.mjs", flat('"a": "off", // why\n"b": ["error", { c: 0, d: "off", e: null }],\n"f": "error", g: /x\\/*y/,')));
	gives(run("biome.json", '{"linter":{"rules":{"style":{"noX":"off","noY":{"level":"off"}}}}}'), "noX", "noY");
	gives(run(".golangci.yml", "linters:\n  disable:\n    - lll\n    # measured: 40 of 41 findings\n    - wsl\nrules:\n  - name: line\n    disabled: true\n"), "lll", "line");
	gives(run(".stylelintrc.yml", "rules:\n  a:\n    max: 0\n    other: null\n  b:\n    severity: off\n"), "severity");
	gives(run(".stylelintrc.yml", "rules:\n  color-named: null\n  unit-list: off # why\n"), "color-named");
});
