// Runs every entry over its own pair: the bad side is found at its path, the good side gives nothing.
import assert from "node:assert/strict";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { join, relative, sep } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { asRunner } from "../../runner-input.mjs";
import { check as checkInput, ENTRIES } from "../check.mjs";
import { check as checkBare } from "../check.mjs";
import { asRunner as runnerInput } from "../../runner-input.mjs";

const check = (input) => checkInput(asRunner(input));

import { check as asBuilt } from "../check.mjs";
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

const places = {
	tree: "docs/command-tree.json",
	readme: "README.md",
	readers: "readers.txt",
	doctor: "doctor.json",
	installs: "installs.json",
	topics: "topics.json",
	verbs: "verbs.json",
	journeys: "journeys.json",
	golden: "cmd/{command}/testdata/{kind}.golden",
	generated: "generated.json",
	components: "ui/bar",
	programFolder: "cmd/{program}/",
	"positional-words": [],
};

// A pair with before/ and after/ is a change against its base.
function run(entry, dir) {
	const before = existsSync(join(dir, "before")) ? read(join(dir, "before")) : undefined;
	const files = existsSync(join(dir, "after")) ? { ...read(dir), ...read(join(dir, "after")) } : read(dir);
	const options = files["widths.json"] ? { widths: JSON.parse(files["widths.json"]) } : undefined;
	return check({ entries: [{ entry, options, places }], files, before });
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
	const at = { tree: "docs/command-tree.json" };
	const got = check({
		entries: [{ entry: "cli-commands-17", places: at }, { entry: "cli-commands-19-3", places: at }],
		files: {},
	});
	assert.deepEqual(got, {
		findings: [],
		notJudged: [
			{ entry: "cli-commands-17", reason: "docs/command-tree.json is not there" },
			{ entry: "cli-commands-19-3", reason: "the place topics is not filled" },
		],
	});
});

test("no merge base is not judged, and a new tree has removed nothing", () => {
	const entries = [{ entry: "cli-output-4-1", places: { tree: "t.json", readers: "r" } }];
	const files = { "t.json": '{"schema":1,"commands":[]}', r: "owned" };
	assert.equal(check({ entries, files }).notJudged.length, 1);
	const first = { entry: "cli-output-4-1", message: "t.json is not at the merge base: nothing to compare with" };
	assert.deepEqual(check({ entries, files, before: {} }), { findings: [], notJudged: [], notes: [first] });
});

const built = (path, more) => ({ path, state: "built", flags: [], exits: [], positionals: "", ...more });
const treeOf = (cmds, more) => JSON.stringify({ schema: 1, commands: cmds, ...more });
const over = (entry, files, before) => check({ entries: [{ entry, places }], files, before });
const found = (entry, files, before) => {
	const got = over(entry, files, before);
	assert.deepEqual(got.notJudged, [], entry);
	return got.findings.map((f) => f.message);
};
const unjudged = (entry, files, before) => {
	const got = over(entry, files, before);
	assert.deepEqual(got.findings, [], entry);
	return got.notJudged.map((n) => n.reason);
};
const tree = "docs/command-tree.json";
// A group, a command under it, a second table and a help row: right code everywhere.
const grouped = {
	[tree]: treeOf([built("p key"), built("p key add", { positionals: "<id> [--out <dir>]", json_kind: "status" }), built("p key show", { positionals: "<rule>" })]),
	"README.md": "| Command |\n| --- |\n| `p key` |\n| `p help` |\n\ntext\n\n| Setting | Is |\n| --- | --- |\n| color | on |\n",
	"verbs.json": "{}",
	"generated.json": "[]",
};

test("a tree with no built command is not judged", () => {
	for (const cmds of [[], [{ path: "p a" }]]) assert.equal(unjudged("cli-commands-17", { [tree]: treeOf(cmds) }).length, 1);
});

test("a readers file with another word is not judged, and a removed --json field is a break", () => {
	const before = { [tree]: treeOf([built("p a")], { json_fields: ["name"] }) };
	const files = { [tree]: treeOf([built("p a")], { json_fields: [] }), "readers.txt": "owned" };
	assert.deepEqual(found("cli-output-4-1", files, before), ["the --json field name was removed and the contract number did not rise"]);
	for (const entry of ["cli-output-4-1", "cli-output-4-2"]) assert.equal(unjudged(entry, { ...files, "readers.txt": "both" }, before).length, 1);
});

test("a group's row, a second table and a help row are right, a gone command under a group is not", () => {
	assert.deepEqual(found("cli-commands-20-1", grouped), []);
	assert.deepEqual(found("cli-commands-20-2", grouped), []);
	const gone = { ...grouped, "README.md": "| Command |\n| --- |\n| `p key` |\n| `p key gone` |\n| `p key add <id>` |\n" };
	assert.deepEqual(found("cli-commands-20-2", gone), ["the table names p key gone, which is no command"]);
});

test("a group carries no verb, a flag's value is no positional, the program names its words", () => {
	assert.deepEqual(found("cli-commands-26-1", grouped), []);
	const words = (list) => check({ entries: [{ entry: "cli-commands-26-2", places: { ...places, "positional-words": list } }], files: grouped });
	assert.deepEqual(words(["rule"]), { findings: [], notJudged: [] });
	assert.equal(words([]).findings.length, 1);
	assert.equal(check({ entries: [{ entry: "cli-commands-26-2", places: { tree } }], files: grouped }).notJudged.length, 1);
});

test("a command's or a group's help may name other commands", () => {
	const files = { ...grouped, "cmd/key/testdata/help.golden": "p key add  Add\np key show  Show\n", "cmd/key/add/testdata/help.golden": "p key add x\np key show x\n" };
	assert.deepEqual(found("cli-output-11", files), []);
});

test("a program with no group has no subject to judge, and no topic at all is a finding for each group", () => {
	assert.deepEqual(unjudged("cli-commands-19-4", { [tree]: treeOf([built("p a")]), "topics.json": "[]" }), ["the command groups of docs/command-tree.json holds nothing to judge"]);
	const two = { [tree]: treeOf([built("p key add"), built("p key show"), built("p unit add")]), "topics.json": "[]" };
	assert.deepEqual(found("cli-commands-19-4", two), ["key is a group of commands and has no help topic", "unit is a group of commands and has no help topic"]);
});

test("a command named for a system is no group of it, the group the tree writes is read too", () => {
	assert.deepEqual(found("cli-commands-27-2", { [tree]: treeOf([built("p show linux")]) }), []);
	assert.deepEqual(found("cli-commands-27-2", { [tree]: treeOf([built("p key macos add"), built("p a", { group: "linux" })]) }), [
		"p key macos add sits in a group named for a system (macos)",
		"p a sits in a group named for a system (linux)",
	]);
});

test("a list of generated files of another form is not judged", () => {
	const list = (text) => ({ ...grouped, "testdata/all.golden": "p key add\np key show\n", "generated.json": text });
	assert.deepEqual(unjudged("cli-output-11", list('{"testdata/all.golden":1}')), ["generated.json is not a list of files"]);
	assert.deepEqual(unjudged("cli-output-11", list('"testdata/all.golden"')), ["generated.json is not a list of files"]);
	assert.equal(found("cli-output-11", list('["testdata"]')).length, 1);
});

test("a conformance call counts after a text that holds a comment's mark, and no method's declaration does", () => {
	const program = (body) => ({ [tree]: treeOf([built("p a")]), "cmd/p/p_test.go": `package main\n${body}\n` });
	for (const body of ['const u = "https://a/*"\nfunc T() { x.Conformance(t) }', "const r = '\"'\nfunc T() { Conformance(t) }", "const q = `/*`\nfunc T() { Conformance(t) }"]) assert.deepEqual(found("cli-environment-13", program(body)), [], body);
	for (const body of ["func (s suite) Conformance(t *T) {}", "/* Conformance(t)", "const q = `\nConformance(t)\n`"]) assert.equal(found("cli-environment-13", program(body)).length, 1, body);
});

test("an input that is a folder is matched", () => {
	const files = { "journeys.json": '{"journeys":[{"name":"a","inputs":["cmd/add"]}]}', "cmd/add/add.go": "" };
	assert.deepEqual(found("tests-journeys-1-2", files), []);
});

test("only a folder the pattern names is a component", () => {
	const files = { "ui/bar/testdata/plain-40": "", "ui/theme/colours.go": "" };
	assert.ok(found("cli-look-8", files).every((m) => m.startsWith("ui/bar ")));
});

test("a row the tree writes in part is not judged", () => {
	const files = { [tree]: treeOf([built("p a", { order: 1 })]) };
	assert.deepEqual(unjudged("cli-commands-29-1", files), ["the command tree writes no summary, examples"]);
});

test("one entry's broken file leaves the others' findings", () => {
	const got = check({
		entries: [{ entry: "tests-journeys-4", places }, { entry: "cli-commands-19-3", places }],
		files: { "journeys.json": '{"journeys":7}', "topics.json": '[{"name":"a"}]' },
	});
	assert.deepEqual([got.findings.length, got.notJudged.map((n) => n.entry)], [1, ["tests-journeys-4"]]);
});

test("an empty input is not judged", () => {
	for (const [entry, file, text] of [["cli-commands-19-3", "topics.json", "[]"], ["tests-journeys-4", "journeys.json", '{"journeys":[]}']]) {
		assert.equal(unjudged(entry, { [file]: text }).length, 1, entry);
	}
});

test("one line names one command, a help golden may be at several widths, a removed field passes where readers are apart", () => {
	const one = { ...grouped, "cmd/add/testdata/list.golden": "p key add\n" };
	assert.deepEqual(found("cli-output-11", one), []);
	const wide = { ...grouped, "cmd/key/testdata/help-40.golden": "p key add\np key show\n", "cmd/key/testdata/help-80.golden": "p key add\np key show\n" };
	const got = check({ entries: [{ entry: "cli-output-11", places: { ...places, golden: "cmd/{command}/testdata/{kind}-*.golden" } }], files: wide });
	assert.deepEqual(got, { findings: [], notJudged: [] });
	const before = { [tree]: treeOf([built("p a")], { json_fields: ["name"] }) };
	assert.deepEqual(found("cli-output-4-2", { [tree]: treeOf([built("p a")]), "readers.txt": "independent" }, before), []);
});

const storedTree = (schema, hidden) => JSON.stringify({ schema, commands: [{ path: "p list", state: "built" }, { path: "p show", state: "built", hidden }] });
const judged = (entry, files, before) => check({ entries: [{ entry, places: { tree: "tree.json", readers: "readers" } }], files, before });

test("a moved tree, a hidden command, changed readers and a schema that is text do not pass", () => {
	const before = { "tree.json": storedTree(1), readers: "independent" };
	assert.equal(judged("cli-output-4-2", { "tree.json": storedTree(1, true), readers: "independent" }, before).findings.length, 1);
	assert.equal(judged("cli-output-4-2", { "tree.json": storedTree(2, true), readers: "owned" }, before).findings.length, 1);
	assert.equal(judged("cli-output-4-1", { "new.json": "", "tree.json": storedTree(1), readers: "owned" }, { "old.json": storedTree(1) }).notJudged.length, 1);
	assert.equal(judged("cli-output-4-1", { "tree.json": storedTree("2", true), readers: "owned" }, { "tree.json": storedTree("10") }).notJudged.length, 1);
});

// What an entry cannot judge is said, not passed.
{
	const run = (entry, places, files, before, options) => checkBare(runnerInput({ entries: [{ entry, places, options }], files, before }));
	const unjudged = (got, reason) => assert.ok(got.notJudged.some((n) => reason.test(n.reason)), JSON.stringify(got));
	const found = (got, message) => assert.ok(got.findings.some((f) => message.test(f.message)), JSON.stringify(got));
	const j = JSON.stringify;

	const tree = (...commands) => j({ commands });
	const cmd = (path, more) => ({ path, state: "built", flags: [], ...more });
	const places = { tree: "tree.json", readers: "readers.txt", components: "gone" };
	const judge = (entry, files, before, options) => run(entry, places, files, before, options);

	test("a command of no known state, and a flag with no type, are named", () => {
		const got = judge("cli-commands-11-1", { "tree.json": tree(cmd("p a", { flags: [{ name: "x" }] }), cmd("p b", { state: "Built" })) });
		unjudged(got, /p b in tree\.json has no state/);
		unjudged(got, /flag x of p a has no type/);
	});

	test("a tree with no json_kind judges no plan and no json sample", () => {
		for (const entry of ["cli-commands-17", "cli-output-3-2"]) unjudged(judge(entry, { "tree.json": tree(cmd("p a")) }), /json_kind/);
	});

	test("an option of another type, or an empty list, is not judged", () => {
		unjudged(judge("cli-commands-17", { "tree.json": tree(cmd("p a", { json_kind: "plan", writes: true, flags: [{ name: "apply", type: "bool" }] })) }, undefined, { planFlags: "apply" }), /planFlags is not a list/);
	});

	test("a components place that matches no folder is named", () => {
		const got = run("cli-look-8", { ...places, components: ["ui/x", "gone"] }, { "tree.json": tree(cmd("p a")), "ui/x/a.go": "" });
		unjudged(got, /gone matches no folder/);
	});

	test("fields kept for independent readers need a base, and the readers file there", () => {
		const files = { "tree.json": tree(cmd("p a")), "readers.txt": "owned\n" };
		unjudged(judge("cli-output-4-2", files), /no merge base/);
	});

	test("a readers file moved in the change that says owned is not at the base", () => {
		const files = { "tree.json": tree(cmd("p a")), "readers.txt": "owned\n" };
		unjudged(judge("cli-output-4-2", files, { "tree.json": files["tree.json"], "old.txt": "independent\n" }), /readers\.txt is not at the merge base/);
	});

	test("a moved tree is told by the ending of its own name, for a bare name and a dotted folder", () => {
		for (const [from, to] of [["gate/duplicates", "gate/baseline"], [".gate/duplicates", ".gate/baseline"]]) {
			const files = { [to]: tree(cmd("p a")), "readers.txt": "owned\n" };
			unjudged(run("cli-output-4-1", { ...places, tree: to }, files, { [from]: files[to], "readers.txt": "owned\n" }), /is not at the merge base/);
		}
	});
}

test("cli-output-4-2: base settings that name another tree, or can't be read, leave it not judged", () => {
	const row = pairs.find((p) => p.entry === "cli-output-4-2" && p.pair === "cli.output.4/2");
	const dir = join(here, "pairs", ...row.pair.split("/"), "good");
	const files = { ...read(dir), ...read(join(dir, "after")) };
	const before = read(join(dir, "before"));
	const named = { ...places, ...row.places };
	const run = (basePlaces, was = before) =>
		asBuilt(runnerInput({ entries: [{ entry: row.entry, places: named, options: row.options, basePlaces }], files, before: was }));
	const unjudged = (got, words) => assert.ok(got.notJudged.some((n) => n.reason.includes(words)), JSON.stringify(got));
	unjudged(run({ ...named, "tree": "elsewhere/x" }), "name elsewhere/x for tree");
	unjudged(run(null), "settings at the merge base can't be read");
	// A first adoption: the base holds neither the settings nor the file, and one line says so.
	const was = { ...before };
	for (const path of [named["tree"]].flat()) delete was[path];
	const got = run({}, was);
	assert.ok(got.notes?.some((n) => n.message.endsWith("nothing to compare with")), JSON.stringify(got));
});
