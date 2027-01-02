// The runner as a CI step starts it: what it says and the code it ends with, over a made-up release.
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { spawnSync } from "node:child_process";
import { appendFileSync, chmodSync, cpSync, existsSync, mkdirSync, readFileSync, rmSync, symlinkSync } from "node:fs";
import { dirname, join } from "node:path";
import { pathToFileURL } from "node:url";
import { test } from "node:test";
import { CONFIG, PIN, UNSET, WAIVERS, commit, config, configOf, entry, folder, git, pin, project, put, release, run, until } from "./made.mjs";

// Finds the word BAD in every text.
const WORDS = `export function check({ entries: [{ entry }], files }) {
	const findings = [];
	for (const [path, text] of Object.entries(files)) {
		const line = (text ?? "").split("\\n").findIndex((l) => l.includes("BAD")) + 1;
		if (line > 0) findings.push({ entry, path, line, message: "holds the word" });
	}
	return { findings, notJudged: [] };
}
`;
const body = (code) => ({ "check.mjs": `export async function check(input) {\n\tconst entry = input.entries[0].entry;\n\tconst path = "a.txt";\n\t${code}\n}\n` });
const words = { "check.mjs": WORDS };
const hex = (data) => createHash("sha256").update(data).digest("hex");
const none = "return { findings: [], notJudged: [] };";
const one = `return { findings: [{ entry, path, line: 1, message: "found" }], notJudged: [] };`;
// A check that throws while it loads, so that the output says whether it was loaded.
const LOADED = `throw new Error("was loaded");\n`;
const loads = { "check.mjs": `${LOADED}${body(none)["check.mjs"]}` };
// A check that sends back what it is given or finds, in a form the runner's output does not change: as many findings as
// it takes, each shorter than the longest message the runner prints whole.
const sends = 'return { findings: Buffer.from(JSON.stringify(seen)).toString("base64").match(/.{1,1500}/g).map((message) => ({ entry, path, line: 1, message })), notJudged: [] };';
const sent = (got, id) => {
	const parts = got.lines.filter((line) => line.startsWith(`rulebook-checks: finding ${id} `));
	assert.notEqual(parts.length, 0, got.said);
	return JSON.parse(Buffer.from(parts.map((line) => line.split(" ").at(-1)).join(""), "base64"));
};
const next = (id) => `; next: gragas explain rulebook-checks ${id}`;
const FOUND = "rulebook-checks: finding words/bad a.txt:1 holds the word";
// The line that says an entry of a whole check is not judged, and why.
const nothing = (id, why) => `rulebook-checks: not judged ${id} the check gave nothing: ${why}${next(id)}`;

test("a commit with nothing to find ends 0 and is named in the last line", (t) => {
	const at = project(t, { "a.txt": "fine\n" }, "words/bad");
	const got = run(t, release(t, { words }), at);
	assert.equal(got.code, 0, got.said);
	assert.equal(got.lines.at(-1), `rulebook-checks: judged: the commit ${git(at, "rev-parse", "HEAD")}`);
	assert.ok(got.lines.includes("rulebook-checks: 3 tracked files, 1 entries: 0 findings, 0 not judged; not red: 0 listed, 0 skipped, 0 outside"), got.said);
});

test("a finding ends 1 with its entry, file and line", (t) => {
	const got = run(t, release(t, { words }), project(t, { "a.txt": "fine\nBAD\n" }, "words/bad"));
	assert.equal(got.code, 1, got.said);
	assert.equal(got.lines[0], "rulebook-checks: finding words/bad a.txt:2 holds the word");
	assert.ok(got.lines.includes("rulebook-checks: gragas explain rulebook-checks words/bad says which rule asks for it"), got.said);
});

test("ts.modules.3 is red over a manifest that is not ESM, and over a project with none", (t) => {
	const own = release(t, { "project-config": true });
	const over = (files) => run(t, own, project(t, files, "project-config/ts-modules-3-type"));
	const good = over({ "package.json": '{\n  "name": "a",\n  "type": "module"\n}\n' });
	assert.equal(good.code, 0, good.said);
	const bad = over({ "package.json": '{\n  "name": "a"\n}\n' });
	assert.equal(bad.code, 1, bad.said);
	assert.match(bad.lines[0], /^rulebook-checks: finding project-config\/ts-modules-3-type package\.json:1 /);
	const missing = over({ "a.txt": "fine\n" });
	assert.equal(missing.code, 1, missing.said);
	assert.match(missing.lines[0], /^rulebook-checks: not judged project-config\/ts-modules-3-type .*; next: gragas explain rulebook-checks project-config\/ts-modules-3-type$/);
});

test("a check that does not judge ends 1 and says how to go on, and the others are judged all the same", (t) => {
	for (const [name, code, reason] of [
		["says so", 'return { findings: [], notJudged: [{ entry, reason: "no such file" }] };', "no such file"],
		["throws", 'throw new Error("it broke");', "the check broke off: it broke"],
		["answers nothing", "return undefined;", "the check gave an answer of another form"],
		["answers for another entry", 'return { findings: [{ entry: "other", path, line: 1, message: "m" }], notJudged: [] };', "the check gave an answer of another form"],
		["leaves out what it did not judge", "return { findings: [] };", "the check gave an answer of another form"],
		["gives a finding no line", 'return { findings: [{ entry, path, message: "m" }], notJudged: [] };', "the check gave an answer of another form"],
	]) {
		const got = run(t, release(t, { odd: body(code), words }), project(t, { "a.txt": "BAD\n" }, "odd/part", "words/bad"));
		assert.equal(got.code, 1, `${name}: ${got.said}`);
		assert.ok(got.lines.includes(`rulebook-checks: not judged odd/part ${reason}${next("odd/part")}`), `${name}: ${got.said}`);
		assert.ok(got.lines.includes(FOUND), `${name}: ${got.said}`);
	}
});

test("a check that does not load or does not end well leaves its own entries not judged, and no more", (t) => {
	const short = [["const LIMIT_MS = 120000;", "const LIMIT_MS = 5000;"]];
	for (const [name, odd, why, edits] of [
		["throws while it loads", loads, "it could not be loaded: was loaded"],
		["has no check", { "check.mjs": "export const other = 1;\n" }, "it has no check(input)"],
		["ends the process with 0", body("process.exit(0);"), "it ended without an answer in the form asked"],
		["ends the process with 3", body("process.exit(3);"), "it ended with 3"],
		["never settles", body("return new Promise(() => {});"), "it ended with 13"],
		["is ended by a signal", body('process.kill(process.pid, "SIGKILL");'), "it was ended by SIGKILL"],
		["hangs in a loop", body('process.on("SIGTERM", () => {}); for (;;) {}'), "it took more than 5 seconds", short],
		["answers too much", body('return { findings: [{ entry, path, line: 1, message: "a".repeat(17 * 1024 * 1024) }], notJudged: [] };'), "its answer is larger than 16777216 bytes"],
	]) {
		const got = run(t, release(t, { odd, words }, edits), project(t, { "a.txt": "BAD\n" }, "odd/part", "words/bad"));
		assert.equal(got.code, 1, `${name}: ${got.said}`);
		assert.ok(got.lines.includes(nothing("odd/part", why)), `${name}: ${got.said}`);
		assert.ok(got.lines.includes(FOUND), `${name}: ${got.said}`);
		assert.deepEqual(got.left, [], `${name}: the private folder is left`);
	}
});

test("an answer for an entry not given, two for one or none for one leaves all of that check's not judged", (t) => {
	const clean = (part) => ({ part, answer: { findings: [], notJudged: [] } });
	const forged = (answers) => ({ "check.mjs": `import { writeSync } from "node:fs";
export function check() {
	writeSync(3, ${JSON.stringify(JSON.stringify({ answers }))});
	process.exit(0);
}
` });
	const twice = "the check gave nothing: the check answered what it was not asked, or one entry twice";
	for (const [name, answers, reason] of [
		["one not given", [clean("one"), clean("two"), clean("three")], twice],
		["two for one", [clean("one"), clean("one"), clean("two")], twice],
		["none for one", [clean("one")], "the check gave nothing: the check left an entry without an answer"],
	]) {
		const got = run(t, release(t, { odd: forged(answers) }), project(t, { "a.txt": "fine\n" }, "odd/one", "odd/two"));
		assert.equal(got.code, 1, `${name}: ${got.said}`);
		for (const id of ["odd/one", "odd/two"]) assert.ok(got.lines.includes(`rulebook-checks: not judged ${id} ${reason}${next(id)}`), `${name}: ${got.said}`);
	}
	const whole = run(t, release(t, { odd: forged([clean("one"), clean("two")]) }), project(t, { "a.txt": "fine\n" }, "odd/one", "odd/two"));
	assert.equal(whole.code, 0, whole.said);
});

test("a check reads nothing outside the private folder, writes no file and starts no program", (t) => {
	const outside = folder(t);
	put(outside, { "secret.txt": "a secret\n" });
	const mark = join(outside, "mark");
	for (const [name, module, call] of [
		["reads outside its folder", 'import { readFileSync } from "node:fs";', `readFileSync(${JSON.stringify(join(outside, "secret.txt"))});`],
		["writes a file", 'import { writeFileSync } from "node:fs";', `writeFileSync(${JSON.stringify(mark)}, "");`],
		["starts a program", 'import { spawnSync } from "node:child_process";', 'spawnSync(process.execPath, ["--version"]);'],
	]) {
		const odd = { "check.mjs": `${module}\nexport function check() {\n\t${call}\n\treturn { findings: [], notJudged: [] };\n}\n` };
		const got = run(t, release(t, { odd, words }), project(t, { "a.txt": "BAD\n" }, "odd/part", "words/bad"));
		assert.equal(got.code, 1, `${name}: ${got.said}`);
		assert.match(got.lines[0], /^rulebook-checks: not judged odd\/part the check broke off: Access to this API has been restricted/, `${name}: ${got.said}`);
		assert.ok(got.lines.includes(FOUND), `${name}: ${got.said}`);
	}
	assert.equal(existsSync(mark), false, "a check wrote a file");
});

test("a check starts in the private folder, finds its texts under numbers, and what it prints is dropped", (t) => {
	const odd = { "check.mjs": `import { readFileSync, readdirSync } from "node:fs";
export function check({ entries: [{ entry }] }) {
	console.log("PRINTED");
	console.error("PRINTED");
	const path = "a.txt";
	const seen = { at: process.cwd(), module: import.meta.url, texts: readdirSync("texts").sort(), stdin: readFileSync(0, "utf8") };
	${sends}
}
` };
	const got = run(t, release(t, { odd }), project(t, { "a.txt": "a\n", "A.txt": "b\n" }, "odd/part"), { input: "a word" });
	assert.equal(got.code, 1, got.said);
	const seen = sent(got, "odd/part");
	assert.ok(seen.module.endsWith("/checks/odd/check.mjs"), seen.module);
	assert.ok(seen.module.startsWith(pathToFileURL(seen.at).href), `${seen.at} does not hold ${seen.module}`);
	assert.deepEqual(seen.texts, ["0", "1", "2", "3"]);
	assert.equal(seen.stdin, "");
	assert.equal(got.said.includes("PRINTED"), false, got.said);
});

test("the exit code is the run's own, whatever a check does to its process", (t) => {
	for (const [name, code, want] of [
		["sets the code beside a finding", `process.exitCode = 1; ${one}`, 1],
		["sets the code later", `setTimeout(() => process.exit(7), 0); ${one}`, 1],
		["leaves a timer", `setInterval(() => {}, 1000); ${none}`, 0],
	]) {
		const got = run(t, release(t, { odd: body(code) }), project(t, { "a.txt": "fine\n" }, "odd/part"));
		assert.equal(got.code, want, `${name}: ${got.said}`);
		assert.equal(got.lines.some((l) => l.includes("not judged odd/part")), false, `${name}: ${got.said}`);
		assert.deepEqual(got.left, [], `${name}: the private folder is left`);
	}
});

test("no entry changes what the next one is given", (t) => {
	const greedy = { "check.mjs": `export function check({ entries: [{ entry }], files }) {
	const found = files["a.txt"] === "BAD\\n" ? [{ entry, path: "a.txt", line: 1, message: "still there" }] : [];
	Reflect.deleteProperty(files, "a.txt");
	try { files["a.txt"] = "fine"; } catch {}
	return { findings: found, notJudged: [] };
}
` };
	const got = run(t, release(t, { greedy }), project(t, { "a.txt": "BAD\n" }, "greedy/one", "greedy/two"));
	assert.equal(got.code, 1, got.said);
	for (const id of ["greedy/one", "greedy/two"]) assert.ok(got.lines.includes(`rulebook-checks: finding ${id} a.txt:1 still there`), got.said);
});

test("a check is given every tracked file with its digest, and text only where there is text", (t) => {
	const tell = { "check.mjs": `export function check(input) {
	const entry = input.entries[0].entry;
	const path = "a.txt";
	const seen = input;
	${sends}
}
` };
	const big = Buffer.alloc(32 * 1024 * 1024 + 1, "a");
	const held = { "a.txt": Buffer.from("\ufeffa\r\n"), "big.txt": big, "bytes.bin": Buffer.from([0xff, 0xfe]), "zero.bin": Buffer.from("a\0b") };
	const at = project(t, held, "tell/part");
	const module = "1".repeat(40);
	git(at, "update-index", "--add", "--cacheinfo", `160000,${module},sub`);
	git(at, "commit", "-q", "-m", "b");
	const got = run(t, release(t, { tell }), at);
	assert.equal(got.code, 1, got.said);
	const { entries, files, sha256, links, submodules } = sent(got, "tell/part");
	assert.deepEqual(Object.keys(files).sort(), [CONFIG, PIN, "a.txt", "big.txt", "bytes.bin", "sub", "zero.bin"].sort());
	assert.equal(files["a.txt"], "\ufeffa\r\n");
	for (const path of ["big.txt", "bytes.bin", "sub", "zero.bin"]) assert.equal(files[path], null, path);
	for (const [path, data] of Object.entries({ ...held, sub: module })) assert.equal(sha256[path], hex(data), path);
	assert.deepEqual([links, submodules], [{}, ["sub"]]);
	const [{ options, ...entry }] = entries;
	assert.deepEqual(entry, { entry: "part", places: {}, made: {} });
	assert.deepEqual(Object.keys(options), ["today"]);
	assert.match(options.today, /^\d{4}-\d{2}-\d{2}$/);
});

test("a link is handed over as the words it holds, and what it leads to is not opened", (t) => {
	const outside = folder(t);
	put(outside, { "secret.txt": "BAD\n" });
	const tell = { "check.mjs": `export function check({ entries: [{ entry }], files, sha256, links }) {
	const path = "a.txt";
	const seen = [files["away"], sha256["away"], links];
	${sends}
}
` };
	const at = project(t, { "a.txt": "fine\n" }, "tell/part", "words/bad");
	const to = join(outside, "secret.txt");
	symlinkSync(to, join(at, "away"));
	commit(at);
	const got = run(t, release(t, { tell, words }), at);
	assert.equal(got.code, 1, got.said);
	assert.equal(got.lines.some((l) => l.startsWith("rulebook-checks: finding words/")), false, got.said);
	assert.deepEqual(sent(got, "tell/part"), [null, hex(to), { away: to }]);
});

test("a command line, a config or a pin that can't be taken ends 2, and no check is loaded", (t) => {
	const of = release(t, { odd: loads });
	const whole = ["--config", CONFIG, "--table", of.table];
	const given = (id, options) => ({ [CONFIG]: configOf({ [id]: entry(options) }) });
	const without = (name) => ({ [CONFIG]: configOf({ "odd/part": Object.fromEntries(Object.entries(entry()).filter(([key]) => key !== name)) }) });
	const rows = [
		["no table", {}, whole.slice(0, 2)],
		["the table twice", {}, [...whole, "--table", of.table]],
		["a short digest", {}, ["--config", CONFIG, "--table", of.table.slice(0, -1)]],
		["large hex digits", {}, ["--config", CONFIG, "--table", `sha256:${"A".repeat(64)}`]],
		["another table's digest", {}, ["--config", CONFIG, "--table", `sha256:${"0".repeat(64)}`]],
		["a word it does not know", {}, [...whole, "--base", "main"]],
		["a config outside the project", {}, ["--config", "../checks.json", "--table", of.table]],
		["a config that is not there", {}, ["--config", "checks.json", "--table", of.table]],
		["a config that is not JSON", { [CONFIG]: "{" }, whole],
		["a config with no entry", { [CONFIG]: '{"checks":{}}' }, whole],
		["a config with another key", { [CONFIG]: JSON.stringify({ checks: { "odd/part": entry() }, more: 1 }) }, whole],
		["an entry of another form", given("odd/part/more", {}), whole],
		["an entry that leaves its folder", given("../odd", {}), whole],
		["an entry that sets the day", given("odd/part", { today: "2020-01-01" }), whole],
		["an entry with a place that is a number", given("odd/part", { places: { a: 1 } }), whole],
		["an entry with made files that are a list", given("odd/part", { made: ["a"] }), whole],
		["an entry with a made file that is a list", given("odd/part", { made: { a: ["a"] } }), whole],
		["an entry with a made file that is no path", given("odd/part", { made: { a: "" } }), whole],
		["an entry with a made file that leaves the project", given("odd/part", { made: { a: "../a" } }), whole],
		["an entry with a made file named by its whole path", given("odd/part", { made: { a: "/etc/hosts" } }), whole],
		["an entry with a made file of git's", given("odd/part", { made: { a: ".git/config" } }), whole],
		["an entry with a made folder that is the project", given("odd/part", { made: { a: "./" } }), whole],
		["an entry with a setting of a later form", given("odd/part", { one: {} }), whole],
		["an entry with no rules", without("rules"), whole],
		["an entry with no level", without("level"), whole],
		["an entry with no files", without("files"), whole],
		["an entry with no exempt", without("exempt"), whole],
		["an entry that is off", given("odd/part", { level: "off" }), whole],
		["an entry whose files are no list", given("odd/part", { files: "web/**" }), whole],
		["an entry whose exempt is no glob", given("odd/part", { exempt: ["[ab].ts"] }), whole],
		["a skip with a member that is not known", { [PIN]: pin([{ expiry: "2999-12-31" }]) }, whole],
		["a skip until a year", { [PIN]: pin([until("9999")]) }, whole],
		["a skip until a day with one digit", { [PIN]: pin([until("2027-1-1")]) }, whole],
		["a skip until a day that nobody owns", { [PIN]: pin([{ until: "2999-12-31" }]) }, whole],
		["a skip in a pattern", { [PIN]: pin([{ in: ["gen/**"] }]) }, whole],
		["a broken skip after a whole one", { [PIN]: pin([{}, { rule: "" }]) }, whole],
		["a pin with a member twice", { [PIN]: pin().replace("{", '{"skip":[],') }, whole],
		["a pin with a zero byte", { [PIN]: Buffer.from(`${pin()}\0`) }, whole],
		["a pin that is not UTF-8", { [PIN]: Buffer.from([0xff, 0xfe]) }, whole],
		["a pin with a byte order mark", { [PIN]: `\ufeff${pin()}` }, whole],
		["a pin that is not JSON", { [PIN]: "{" }, whole],
		["a pin whose publishers are no list", { [PIN]: pin([], { publishers: "acme" }) }, whole],
		["a pin with publishers beside its rulebooks", { [PIN]: pin().replace("{", '{"publishers":["acme"],') }, whole],
	];
	for (const [name, files, args] of rows) {
		const got = run(t, of, project(t, { "a.txt": "fine\n", ...files }, "odd/part"), { args });
		assert.equal(got.code, 2, `${name}: ${got.said}`);
		assert.match(got.lines[0], /^rulebook-checks: nothing was judged: /, name);
		assert.equal(got.lines.length, 1, `${name}: ${got.said}`);
		assert.equal(got.said.includes("was loaded"), false, `${name}: the check was loaded`);
	}
	const control = run(t, of, project(t, { "a.txt": "fine\n" }, "odd/part"));
	assert.ok(control.said.includes("was loaded"), "a loaded check does not say so, so the rows above hold nothing");
});

test("a config that is a link is not read", (t) => {
	const at = project(t, { "a.txt": "fine\n", "real.json": config("words/bad") }, "words/bad");
	rmSync(join(at, CONFIG));
	symlinkSync(join(at, "real.json"), join(at, CONFIG));
	commit(at);
	const got = run(t, release(t, { words }), at);
	assert.equal(got.code, 2, got.said);
	assert.match(got.said, /is not a plain file/);
});

test("a check the pin or the table does not hold is not loaded, and is not judged", (t) => {
	const at = (more) => project(t, { "a.txt": "BAD\n", ...more }, "odd/part");
	const rows = [
		["a publisher the pin does not name", () => {}, { [PIN]: pin([], { publishers: ["other"] }) }, /a publisher \.gragas\/pin\.json does not name/],
		["a pin with no publisher", () => {}, { [PIN]: pin([], {}) }, /a publisher \.gragas\/pin\.json does not name/],
		["a changed file", (dir) => appendFileSync(join(dir, "check.mjs"), "\n"), {}, /does not hold the files its row/],
		["a file too many", (dir) => put(dir, { "more.mjs": "" }), {}, /does not hold the files its row/],
		["a file too few", (dir) => rmSync(join(dir, "note.txt")), {}, /does not hold the files its row/],
		["a link in its folder", (dir) => symlinkSync("note.txt", join(dir, "more.txt")), {}, /is not a plain file/],
	];
	for (const [name, change, more, want] of rows) {
		const of = release(t, { odd: { ...loads, "note.txt": "a\n" } });
		change(join(of.root, "checkers/odd"));
		const got = run(t, of, at(more));
		assert.equal(got.code, 1, `${name}: ${got.said}`);
		assert.match(got.lines[0], /^rulebook-checks: not judged odd\/part /, name);
		assert.match(got.lines[0], want, name);
		assert.equal(got.said.includes("was loaded"), false, `${name}: the check was loaded`);
	}
	const gone = run(t, release(t, { words }), at({}));
	assert.equal(gone.code, 1, gone.said);
	assert.match(gone.lines[0], /not judged odd\/part the installed release has no check odd /);
});

test("code that node takes in before the runner ends the run", (t) => {
	const of = release(t, { odd: loads });
	const at = project(t, { "a.txt": "fine\n" }, "odd/part");
	for (const [name, how, want] of [
		["NODE_COMPILE_CACHE", { env: { NODE_COMPILE_CACHE: folder(t) } }, "empty NODE_COMPILE_CACHE on this step"],
		["an argument of node's", { node: ["--no-warnings"] }, "leave them out"],
	]) {
		const got = run(t, of, at, how);
		assert.equal(got.code, 2, `${name}: ${got.said}`);
		assert.ok(got.lines[0].endsWith(want), `${name}: ${got.said}`);
		assert.equal(got.said.includes("was loaded"), false, `${name}: the check was loaded`);
	}
});

test("a node without the permission switch, or a temporary folder with a * in its path, ends the run with 2", (t) => {
	const at = project(t, { "a.txt": "fine\n" }, "odd/part");
	const star = join(folder(t), "a*b");
	put(star, { keep: "" });
	for (const [name, edits, how, want] of [
		["no such switch", [['const PERMISSION = "--permission";', 'const PERMISSION = "--no-such-switch";']], {}, "run a newer one"],
		["a * in the path", [], { env: { TMPDIR: star, TMP: star, TEMP: star } }, "holds a *"],
	]) {
		const got = run(t, release(t, { odd: loads }, edits), at, how);
		assert.equal(got.code, 2, `${name}: ${got.said}`);
		assert.ok(got.lines[0].endsWith(want), `${name}: ${got.said}`);
		assert.equal(got.said.includes("was loaded"), false, `${name}: the check was loaded`);
	}
});

test("a check's process has none of the variables of the step or of the runner", (t) => {
	const names = body('return { findings: [], notJudged: [{ entry, reason: "seen: " + Object.keys(process.env).sort().join(" ") }] };');
	const env = { HOME: folder(t), API_TOKEN: "made-up", GITHUB_ENV: "made-up", GIT_DIR: "made-up", NODE_AUTH_TOKEN: "made-up", path: "made-up" };
	const got = run(t, release(t, { names }), project(t, { "a.txt": "fine\n" }, "names/part"), { env });
	assert.equal(got.code, 1, got.said);
	assert.equal(got.lines[0], `rulebook-checks: not judged names/part seen: ${next("names/part")}`);
	assert.equal(got.said.includes("made-up"), false, got.said);
});

test("one.mjs loads no check where node does not hold its process", (t) => {
	const of = release(t, { words });
	const at = folder(t);
	cpSync(join(of.root, "checkers/rulebook-checks/one.mjs"), join(at, "one.mjs"));
	put(at, { "package.json": "{}\n", "checks/odd/check.mjs": loads["check.mjs"], "input.json": "{}" });
	const read = `--allow-fs-read=${at}`;
	const answered = (switches) => spawnSync(process.execPath, [...switches, join(at, "one.mjs"), "odd"], { cwd: at, stdio: ["ignore", "ignore", "ignore", "pipe"], timeout: 60000 }).output[3].toString("utf8");
	for (const [name, switches] of [
		["no switch at all", []],
		["writing allowed", ["--permission", read, "--allow-fs-write=*"]],
		["writing allowed in its own folder", ["--permission", read, `--allow-fs-write=${at}`]],
		["starting a program allowed", ["--permission", read, "--allow-child-process"]],
		["reading everything allowed", ["--permission", "--allow-fs-read=*"]],
	]) assert.equal(answered(switches), '{"unloaded":"node does not hold its process, so it was not loaded"}', name);
	assert.match(answered(["--permission", read]), /it could not be loaded: was loaded/);
});

test("no program of the project's is started", (t) => {
	const mark = join(folder(t), "started");
	const script = `#!/bin/sh\n: > '${mark}'\nexit 1\n`;
	const at = project(t, { "a.txt": "fine\n", "git": script, "tools/git": script, "node_modules/.bin/git": script, ".gitattributes": "*.txt filter=odd diff=odd\n" }, "words/bad");
	for (const file of ["git", "tools/git", "node_modules/.bin/git"]) chmodSync(join(at, file), 0o755);
	commit(at);
	for (const name of ["core.fsmonitor", "filter.odd.clean", "filter.odd.smudge", "diff.odd.textconv", "diff.external"]) git(at, "config", name, join(at, "git"));
	const upper = folder(t);
	put(upper, { "node_modules/.bin/git": script });
	chmodSync(join(upper, "node_modules/.bin/git"), 0o755);
	const path = ["", ".", "tools", join(at, "tools"), join(at, "node_modules/.bin"), join(upper, "node_modules/.bin")];
	const got = run(t, release(t, { words }), at, { path });
	assert.equal(got.code, 0, got.said);
	assert.equal(existsSync(mark), false, "a program of the project's was started");
});

test("a tree that is not the commit's ends 2, and --worktree judges it and says so", (t) => {
	const of = release(t, { words });
	for (const [name, change, code] of [
		["a changed file", (at) => put(at, { "a.txt": "BAD\n" }), 1],
		["a changed file that is staged", (at) => { put(at, { "a.txt": "BAD\n" }); git(at, "add", "-A"); }, 1],
		["a file that is gone", (at) => rmSync(join(at, "a.txt")), 0],
	]) {
		const at = project(t, { "a.txt": "fine\n" }, "words/bad");
		change(at);
		const got = run(t, of, at);
		assert.equal(got.code, 2, `${name}: ${got.said}`);
		assert.match(got.lines[0], /1 tracked files are not the commit's \(a\.txt\)/, name);
		const tree = run(t, of, at, { args: ["--config", CONFIG, "--table", of.table, "--worktree"] });
		assert.equal(tree.code, code, `${name}: ${tree.said}`);
		assert.equal(tree.lines.at(-1), "rulebook-checks: the working tree was judged, not a commit", name);
	}
});

test("a config or a pin that is not among the commit's files ends 2, and --worktree takes it", (t) => {
	const of = release(t, { words });
	for (const [name, path, data] of [
		["the config", CONFIG, config("words/bad")],
		["the pin", PIN, pin()],
	]) {
		for (const [how, ignored] of [["untracked", ""], ["ignored", `${path}\n`]]) {
			const at = project(t, { "a.txt": "fine\n", ".gitignore": ignored }, "words/bad");
			git(at, "rm", "-q", "--cached", "--ignore-unmatch", path);
			// Not commit(), which would add the file back. An ignored one was never added.
			git(at, "commit", "-q", "--allow-empty", "-m", "b");
			put(at, { [path]: data });
			const got = run(t, of, at);
			assert.equal(got.code, 2, `${name}, ${how}: ${got.said}`);
			assert.ok(got.lines[0].startsWith(`rulebook-checks: nothing was judged: not among the commit's files: ${path}. `), `${name}, ${how}: ${got.said}`);
			const tree = run(t, of, at, { args: ["--config", CONFIG, "--table", of.table, "--worktree"] });
			assert.equal(tree.code, 0, `${name}, ${how}: ${tree.said}`);
		}
	}
});

test("a file git does not track is not judged", (t) => {
	const at = project(t, { "a.txt": "fine\n" }, "words/bad");
	put(at, { "new.txt": "BAD\n" });
	const got = run(t, release(t, { words }), at);
	assert.equal(got.code, 0, got.said);
});

test("what a check says begins no line and gives no command to the CI", (t) => {
	const text = "a\n::error::b\r##[group]c\u001b[31m\u202ed\u2028e";
	const loud = body(`return { findings: [{ entry, path: "x\\n::error::y", line: 1, message: ${JSON.stringify(text)} }], notJudged: [] };`);
	const got = run(t, release(t, { loud }), project(t, { "a.txt": "fine\n" }, "loud/part"));
	assert.equal(got.code, 1, got.said);
	assert.equal(got.lines[0], "rulebook-checks: finding loud/part x\\u{a}::error::y:1 a\\u{a}::error::b\\u{d}#\\u{23}[group]c\\u{1b}[31m\\u{202e}d\\u{2028}e");
	for (const line of got.lines) assert.ok(line.startsWith("rulebook-checks: "), line);
});

// One project with the word in a.txt, judged by a config entry of these members under these skips.
const judgedBy = (t, more, held, files = { "a.txt": "BAD\n" }, of = { words }, part = "bad") =>
	run(t, release(t, of), project(t, { ...files, [CONFIG]: configOf({ [`${Object.keys(of)[0]}/${part}`]: entry(more) }), [PIN]: pin(held) }));
// The same by an entry whose findings are ordinary. One of words/bad is strict, since no column holds it.
const PLAIN = "stylesheets/web-tokens-13";
const plainBy = (t, more, held, files) => judgedBy(t, more, held, files, { stylesheets: words }, "web-tokens-13");

test("a skip clears a finding of its rule in its places until its day, and is printed", (t) => {
	const today = new Date().toISOString().slice(0, 10);
	// Taken again after the runs: over midnight the row of today would say nothing.
	const rows = [
		["of the whole project", {}, 0],
		["of the file", { in: ["a.txt"] }, 0],
		["of one place of two", { in: ["b", "a.txt"] }, 0],
		["on its last day", until(today), 0],
		["past its day", until("2020-01-01"), 1],
		["of another rule", { rule: "a.rule.2" }, 1],
		["of another path", { in: ["b.txt"] }, 1],
	].map(([name, one, want]) => [name, one, want, plainBy(t, {}, [one])]);
	const later = new Date().toISOString().slice(0, 10) !== today;
	for (const [name, one, want, got] of rows) {
		if (later && one.until === today) continue;
		assert.equal(got.code, want, `${name}: ${got.said}`);
		const day = one.until === undefined ? ", no last day" : ` until ${one.until}`;
		assert.equal(got.lines[0], want === 0 ? `rulebook-checks: skipped ${PLAIN} a.txt:1 by skip 1${day}` : `rulebook-checks: finding ${PLAIN} a.txt:1 holds the word`, `${name}: ${got.said}`);
		assert.ok(got.lines.includes(`rulebook-checks: 3 tracked files, 1 entries: ${want} findings, 0 not judged; not red: 0 listed, ${1 - want} skipped, 0 outside`), `${name}: ${got.said}`);
		assert.equal(got.lines.includes(`rulebook-checks: expired ${PLAIN} a.txt:1 was skipped by skip 1${day}`), name === "past its day", `${name}: ${got.said}`);
	}
	const older = plainBy(t, {}, [{ in: ["old"] }], { "older/a.txt": "BAD\n" });
	assert.equal(older.code, 1, older.said);
	const below = plainBy(t, {}, [{ in: ["old"] }], { "old/a/a.txt": "BAD\n" });
	assert.equal(below.code, 0, below.said);
});

test("a strict finding is cleared by a skip with a day that names its file alone, and a wider one is said", (t) => {
	const kept = "rulebook-checks: kept words/bad ci/a.txt:1 skip 1 does not excuse it: write a line with until that names this file in its in";
	for (const [name, one, want] of [
		["the file, with a day", until("2999-12-31", { in: ["ci/a.txt"] }), 0],
		["the file, with no day", { in: ["ci/a.txt"] }, 1],
		["its folder, with a day", until("2999-12-31", { in: ["ci"] }), 1],
		["the whole project, with a day", until("2999-12-31"), 1],
		["the whole project, with no day", {}, 1],
	]) {
		const got = judgedBy(t, {}, [one], { "ci/a.txt": "BAD\n" });
		assert.equal(got.code, want, `${name}: ${got.said}`);
		assert.equal(got.lines[0], want === 0 ? "rulebook-checks: skipped words/bad ci/a.txt:1 by skip 1 until 2999-12-31" : "rulebook-checks: finding words/bad ci/a.txt:1 holds the word", `${name}: ${got.said}`);
		assert.equal(got.lines.includes(kept), want === 1, `${name}: ${got.said}`);
	}
});

test("each rule of an entry needs a skip, and each one's place in the list is printed", (t) => {
	const rules = { rules: ["a.rule.1", "a.rule.2"] };
	const both = plainBy(t, rules, [until("2998-01-01"), { rule: "a.rule.2", in: ["a.txt"] }]);
	assert.equal(both.code, 0, both.said);
	assert.equal(both.lines[0], `rulebook-checks: skipped ${PLAIN} a.txt:1 by skip 1 until 2998-01-01; skip 2, no last day`);
	const one = plainBy(t, rules, [{}]);
	assert.equal(one.code, 1, one.said);
	assert.equal(one.lines[0], `rulebook-checks: finding ${PLAIN} a.txt:1 holds the word`);
});

test("what a skip holds beside its rule, its places and its day is not printed", (t) => {
	const got = plainBy(t, {}, [{ owner: "SAID", reason: "SAID", approved_by: "SAID" }]);
	assert.equal(got.code, 0, got.said);
	assert.equal(got.said.includes("SAID"), false, got.said);
});

test("a finding outside files or in exempt is counted and not red", (t) => {
	const files = { "web/a.txt": "BAD\n" };
	for (const [name, more, want] of [
		["not in files", { files: ["app/**"] }, 0],
		["in files", { files: ["web/**"] }, 1],
		["in exempt", { exempt: ["web/a.txt"] }, 0],
		["its folder in exempt", { exempt: ["web"] }, 0],
		["not in exempt", { exempt: ["app/**"] }, 1],
	]) {
		const got = judgedBy(t, more, undefined, files);
		assert.equal(got.code, want, `${name}: ${got.said}`);
		assert.equal(got.lines[0], want === 0 ? "rulebook-checks: outside words/bad: 1" : "rulebook-checks: finding words/bad web/a.txt:1 holds the word", name);
	}
	const two = judgedBy(t, { exempt: ["web/**"] }, undefined, { "web/a.ts": "BAD\n", ".github/workflows/ci.yml": "BAD\n" });
	assert.equal(two.code, 1, two.said);
	assert.deepEqual(two.lines.slice(0, 2), ["rulebook-checks: finding words/bad .github/workflows/ci.yml:1 holds the word", "rulebook-checks: outside words/bad: 1"]);
	const root = judgedBy(t, { exempt: ["**"] }, undefined);
	assert.equal(root.code, 0, root.said);
});

test("a finding at a path that leaves the project is red, whatever lifts the others", (t) => {
	const away = { away: body('return { findings: [{ entry, path: "../a.txt", line: 1, message: "found" }], notJudged: [] };') };
	for (const [name, more, held] of [
		["a skip of the whole project", {}, [{}]],
		["files that do not reach it", { files: ["web/**"] }],
		["exempt that takes in everything", { exempt: ["**"] }],
		["a warning", { level: "warning" }],
	]) {
		const got = judgedBy(t, more, held, { "a.txt": "fine\n" }, away);
		assert.equal(got.code, 1, `${name}: ${got.said}`);
		assert.equal(got.lines[0], "rulebook-checks: finding away/bad ../a.txt:1 found", name);
	}
});

test("a warning or an info is printed and not red, and a check that gave no answer is red all the same", (t) => {
	for (const level of ["warning", "info"]) {
		const got = judgedBy(t, { level });
		assert.equal(got.code, 0, got.said);
		assert.equal(got.lines[0], `rulebook-checks: ${level} words/bad a.txt:1 holds the word`);
		assert.ok(got.lines.includes("rulebook-checks: 3 tracked files, 1 entries: 0 findings, 0 not judged; not red: 1 listed, 0 skipped, 0 outside"), got.said);
	}
	const warned = { [CONFIG]: configOf({ "odd/part": entry({ level: "warning" }) }) };
	const over = (code, files = {}, change = () => {}) => {
		const of = release(t, { odd: body(code) });
		change(join(of.root, "checkers/odd"));
		return run(t, of, project(t, { "a.txt": "fine\n", ...warned, ...files }, "odd/part"));
	};
	const says = (reason) => `return { findings: [], notJudged: [{ entry, reason: ${JSON.stringify(reason)} }] };`;
	for (const reason of ["no such file", "the check broke off: it broke", "the check gave nothing: it ended with 3", "the check gave an answer of another form"]) {
		const got = over(says(reason));
		assert.equal(got.code, 0, `${reason}: ${got.said}`);
		assert.equal(got.lines[0], `rulebook-checks: warning odd/part not judged: ${reason}${next("odd/part")}`);
	}
	for (const [name, got] of [
		["throws", over('throw new Error("it broke");')],
		["ends the process", over("process.exit(3);")],
		["answers in another form", over("return { findings: [] };")],
		["has another digest", over(none, {}, (dir) => appendFileSync(join(dir, "check.mjs"), "\n"))],
		["has a publisher the pin does not name", over(none, { [PIN]: pin([], { publishers: ["other"] }) })],
	]) {
		assert.equal(got.code, 1, `${name}: ${got.said}`);
		assert.match(got.lines[0], /^rulebook-checks: not judged odd\/part /, name);
	}
});

test("what is not judged is lifted by no skip, no files and no exempt", (t) => {
	const skips = { skips: body('return { findings: [], notJudged: [{ entry, reason: "no such file" }] };') };
	for (const [name, more, held] of [
		["a skip of the whole project", {}, [{}]],
		["files", { files: ["web/**"] }],
		["exempt", { exempt: ["**"] }],
	]) {
		const got = judgedBy(t, more, held, { "a.txt": "fine\n" }, skips);
		assert.equal(got.code, 1, `${name}: ${got.said}`);
		assert.equal(got.lines[0], `rulebook-checks: not judged skips/bad no such file${next("skips/bad")}`, name);
	}
});

test("a skip counts as the commit's pin holds it, and --worktree reads the pin as it is", (t) => {
	const of = release(t, { stylesheets: words });
	const args = ["--config", CONFIG, "--table", of.table, "--worktree"];
	const at = project(t, { "a.txt": "BAD\n" }, PLAIN);
	put(at, { [PIN]: pin([{}]) });
	const changed = run(t, of, at);
	assert.equal(changed.code, 2, changed.said);
	assert.match(changed.lines[0], /1 tracked files are not the commit's \(\.gragas\/pin\.json\)/);
	const read = run(t, of, at, { args });
	assert.equal(read.code, 0, read.said);
	assert.equal(read.lines[0], `rulebook-checks: skipped ${PLAIN} a.txt:1 by skip 1, no last day`);

	// A pin written after the files were held to the commit is not opened, so it lifts nothing.
	const late = release(t, { stylesheets: words }, [["\tnoneLeftOver(project, tree);\n", `\twriteFileSync(join(project, PIN), ${JSON.stringify(pin([{}]))});\n\tnoneLeftOver(project, tree);\n`]]);
	const held = run(t, late, project(t, { "a.txt": "BAD\n" }, PLAIN));
	assert.equal(held.code, 1, held.said);
	assert.equal(held.lines[0], `rulebook-checks: finding ${PLAIN} a.txt:1 holds the word`);

	const link = project(t, { "a.txt": "BAD\n", "real.json": pin([{}]) }, PLAIN);
	rmSync(join(link, PIN));
	symlinkSync("../real.json", join(link, PIN));
	commit(link);
	for (const more of [{}, { args }]) {
		const got = run(t, of, link, more);
		assert.equal(got.code, 2, got.said);
		assert.match(got.lines[0], /nothing was judged: \.gragas\/pin\.json is no plain file of text/);
	}
});

test("a waivers file ends the run with 2 whatever it is, and says where an exception goes", (t) => {
	const of = release(t, { words });
	const args = ["--config", CONFIG, "--table", of.table, "--worktree"];
	for (const path of [WAIVERS, ".gragas/waivers.yaml"]) {
		const want = `rulebook-checks: nothing was judged: ${path} is not read: delete it. An exception is a line of skip in ${PIN}`;
		const made = (files, change = () => {}) => {
			const at = project(t, { "a.txt": "fine\n", ...files }, "words/bad");
			change(at);
			return at;
		};
		for (const [name, at] of [
			["tracked", made({ [path]: "{}\n" })],
			["tracked and empty", made({ [path]: "" })],
			["untracked", made({}, (root) => put(root, { [path]: "{}\n" }))],
			["ignored", made({ ".gitignore": `${path}\n` }, (root) => put(root, { [path]: "{}\n" }))],
			["a folder", made({}, (root) => mkdirSync(join(root, path)))],
			["a tracked folder", made({ [`${path}/a`]: "a\n" })],
			["a link", made({}, (root) => symlinkSync("../a.txt", join(root, path)))],
			["a tracked link that leads nowhere", made({}, (root) => { symlinkSync("gone", join(root, path)); commit(root); })],
		]) {
			for (const more of [{}, { args }]) {
				const got = run(t, of, at, more);
				assert.equal(got.code, 2, `${path}, ${name}: ${got.said}`);
				assert.deepEqual(got.lines, [want], `${path}, ${name}`);
			}
		}
	}
});

// A check that hands its whole input over as a finding, and the input it handed over.
const tell = { "check.mjs": `export function check(input) {\n\tconst entry = input.entries[0].entry;\n\tconst path = "a.txt";\n\tconst seen = input;\n\t${sends}\n}\n` };
const told = (got) => sent(got, "tell/part");
const against = (ref) => ({ env: { GRAGAS_BASE_REF: ref } });

// A project whose branch before holds old, and whose commit holds now beside it. A path of now set to null is gone.
function changed(t, old, now, ...ids) {
	const at = project(t, old, ...ids);
	git(at, "branch", "before");
	put(at, Object.fromEntries(Object.entries(now).filter(([, data]) => data !== null)));
	for (const [path, data] of Object.entries(now)) if (data === null) rmSync(join(at, path));
	commit(at);
	return at;
}

test("a check is given the files of the merge base, with the options and places its entry had there", (t) => {
	const settings = (max, ...places) => ({ [CONFIG]: configOf({ "tell/part": entry({ max, places: { counts: places } }) }) });
	const at = project(t, { ...settings(1, "old.json"), "same.txt": "same\n", "old.json": "1\n", "a.txt": "old\n", "zero.bin": Buffer.from("a\0b") }, "tell/part");
	const module = "1".repeat(40);
	git(at, "update-index", "--add", "--cacheinfo", `160000,${module},sub`);
	symlinkSync("a.txt", join(at, "way"));
	git(at, "add", "way");
	git(at, "commit", "-q", "-m", "b");
	git(at, "branch", "before");
	put(at, { ...settings(2, "new.json"), "new.json": "2\n", "a.txt": "new\n" });
	for (const path of ["old.json", "zero.bin", "way"]) rmSync(join(at, path));
	git(at, "add", "new.json", "a.txt", "old.json", "zero.bin", "way", CONFIG);
	git(at, "commit", "-q", "-m", "c");
	const got = run(t, release(t, { tell }), at, against("before"));
	assert.equal(got.code, 1, got.said);
	assert.equal(got.said.includes("no merge base"), false, got.said);
	const { entries, files, base } = told(got);
	assert.deepEqual([files["a.txt"], files["new.json"], files["old.json"], files["same.txt"]], ["new\n", "2\n", undefined, "same\n"]);
	assert.deepEqual(Object.keys(base.files).sort(), [CONFIG, PIN, "a.txt", "old.json", "same.txt", "sub", "way", "zero.bin"].sort());
	assert.deepEqual([base.files["a.txt"], base.files["old.json"], base.files["same.txt"], base.files["zero.bin"], base.files.way, base.files.sub], ["old\n", "1\n", "same\n", null, null, null]);
	for (const [path, data] of Object.entries({ "a.txt": "old\n", "same.txt": "same\n", "zero.bin": "a\0b", way: "a.txt", sub: module })) assert.equal(base.sha256[path], hex(data), path);
	assert.deepEqual([base.links, base.submodules], [{ way: "a.txt" }, ["sub"]]);
	const [{ options, places, baseOptions, basePlaces }] = entries;
	assert.deepEqual([options.max, places, baseOptions, basePlaces], [2, { counts: ["new.json"] }, { max: 1 }, { counts: ["old.json"] }]);
});

test("a base that can't be read is said, and no check is given one", (t) => {
	const of = release(t, { tell });
	const pair = () => changed(t, { "a.txt": "old\n" }, { "a.txt": "new\n" }, "tell/part");
	const rows = [
		["not set", pair, {}, "GRAGAS_BASE_REF is not set"],
		["set to nothing", pair, against(""), "GRAGAS_BASE_REF is not set"],
		["a branch that is not there", pair, against("nowhere"), "this clone has no commit nowhere"],
		["a shallow clone", () => {
			const to = join(folder(t), "clone");
			git(pair(), "clone", "-q", "-c", "core.autocrlf=false", "--depth", "1", "--no-single-branch", pathToFileURL(pair()).href, to);
			return to;
		}, against("origin/before"), "this clone is shallow"],
		["no commit in common", () => {
			const at = pair();
			git(at, "switch", "-q", "--orphan", "other");
			put(at, { [PIN]: pin(), [CONFIG]: config("tell/part"), "a.txt": "x\n" });
			commit(at);
			return at;
		}, against("before"), "before and HEAD have no merge base"],
		["two merge bases", () => {
			const at = pair();
			const left = git(at, "rev-parse", "HEAD");
			git(at, "switch", "-q", "--create", "right", "before");
			put(at, { "b.txt": "b\n" });
			commit(at);
			const right = git(at, "rev-parse", "HEAD");
			git(at, "merge", "-q", "-m", "m", left);
			git(at, "switch", "-q", "--detach", left);
			git(at, "merge", "-q", "-m", "m", right);
			return at;
		}, against("right"), "right and HEAD have more than one merge base"],
		["an object that is gone", () => {
			const at = pair();
			const id = git(at, "rev-parse", "before:a.txt");
			rmSync(join(at, ".git/objects", id.slice(0, 2), id.slice(2)), { force: true });
			return at;
		}, against("before"), "this clone does not hold the object"],
		["a project below the top whose folder was moved", () => {
			const top = folder(t);
			git(top, "init", "-q");
			git(top, "config", "core.autocrlf", "false");
			const held = { [PIN]: pin(), [CONFIG]: config("tell/part"), "a.txt": "old\n" };
			put(join(top, "apps/a"), held);
			commit(top);
			git(top, "branch", "before");
			for (const path of Object.keys(held)) rmSync(join(top, "apps/a", path));
			put(join(top, "apps/b"), { ...held, "a.txt": "new\n" });
			commit(top);
			return join(top, "apps/b");
		}, against("before"), "the project's folder is not the top of its repository"],
	];
	for (const [name, made, more, why] of rows) {
		const got = run(t, of, made(), more);
		assert.equal(got.code, 1, `${name}: ${got.said}`);
		assert.ok(got.said.includes(`rulebook-checks: no merge base, so nothing was compared with one: ${why}`), `${name}: ${got.said}`);
		const { entries: [held], ...input } = told(got);
		for (const key of ["base"]) assert.equal(Object.hasOwn(input, key), false, name);
		for (const key of ["baseOptions", "basePlaces"]) assert.equal(Object.hasOwn(held, key), false, name);
	}
	assert.ok(run(t, of, pair()).said.split("\n").includes(UNSET));
	const odd = run(t, release(t, { tell: loads }), changed(t, { "a.txt": "old\n" }, { "a.txt": "new\n" }, "tell/part"), against("--all"));
	assert.equal(odd.code, 2, odd.said);
	assert.match(odd.said, /GRAGAS_BASE_REF is not the name of one revision/);
});

test("a base ref that stands for more than one ref ends 2 and names them, and one that is one ref is taken", (t) => {
	const of = release(t, { tell });
	const loaded = release(t, { tell: loads });
	const made = (...refs) => {
		const at = changed(t, { "a.txt": "old\n" }, { "a.txt": "new\n" }, "tell/part");
		for (const [name, to] of refs) git(at, "update-ref", name, to);
		return at;
	};
	const remote = ["refs/remotes/origin/main", "before"];
	const tag = ["refs/tags/origin/main", "HEAD"];
	const branch = ["refs/heads/origin/main", "HEAD"];
	for (const [name, at, ref, names] of [
		["a tag beside the remote's branch", made(remote, tag), "origin/main", ["refs/tags/origin/main", "refs/remotes/origin/main"]],
		["a local branch beside the remote's", made(remote, branch), "origin/main", ["refs/heads/origin/main", "refs/remotes/origin/main"]],
		["all three", made(remote, tag, branch), "origin/main", ["refs/tags/origin/main", "refs/heads/origin/main", "refs/remotes/origin/main"]],
		["a tag beside a local branch", made(["refs/tags/before", "HEAD"]), "before", ["refs/tags/before", "refs/heads/before"]],
		["a tag beside a remote with a head", made(["refs/remotes/origin/HEAD", "before"], ["refs/tags/origin", "HEAD"]), "origin", ["refs/tags/origin", "refs/remotes/origin/HEAD"]],
	]) {
		const got = run(t, loaded, at, against(ref));
		assert.equal(got.code, 2, `${name}: ${got.said}`);
		assert.deepEqual(got.lines, [`rulebook-checks: nothing was judged: GRAGAS_BASE_REF: ${ref} stands for more than one ref, ${names.join(" and ")}: write the ref in full, such as ${names.at(-1)}`], name);
	}
	for (const [name, at] of [
		["a ref in full that is not there", made(tag)],
		["a ref in full that is not there, with a tag of that very name", made(["refs/tags/refs/remotes/origin/main", "HEAD"])],
	]) {
		const got = run(t, loaded, at, against(remote[0]));
		assert.equal(got.code, 2, `${name}: ${got.said}`);
		assert.deepEqual(got.lines, [`rulebook-checks: nothing was judged: GRAGAS_BASE_REF: this clone has no ref ${remote[0]}: fetch it, or name one it has`], name);
	}
	const both = made(remote, tag, branch, ["refs/tags/refs/remotes/origin/main", "HEAD"]);
	for (const [name, at, ref] of [
		["the remote's branch alone", made(remote), "origin/main"],
		["a folder of refs with that name beside it", made(remote, ["refs/tags/origin/main/a", "HEAD"]), "origin/main"],
		["the ref in full beside the two", both, "refs/remotes/origin/main"],
		["a commit's id beside a tag and a branch of that name", (() => {
			const id = git(both, "rev-parse", "before");
			git(both, "update-ref", `refs/tags/${id}`, "HEAD");
			git(both, "update-ref", `refs/heads/${id}`, "HEAD");
			return both;
		})(), git(both, "rev-parse", "before")],
	]) {
		const got = run(t, of, at, against(ref));
		assert.equal(got.code, 1, `${name}: ${got.said}`);
		assert.equal(told(got).base.files["a.txt"], "old\n", `${name}: ${got.said}`);
	}
	const digits = made(remote);
	assert.equal(run(t, of, digits, against(git(digits, "rev-parse", "before").slice(0, 12))).code, 1);
	const unlisted = run(t, release(t, { tell: loads }, [['git("for-each-ref"', 'git("no-such-command"']]), made(remote), against("origin/main"));
	assert.equal(unlisted.code, 2, unlisted.said);
	assert.match(unlisted.lines[0], /^rulebook-checks: nothing was judged: git no-such-command ended with 1/);
});

test("a base ref for which git reads another commit than its ref holds ends 2", (t) => {
	const full = "refs/remotes/origin/main";
	const at = changed(t, { "a.txt": "old\n" }, { "a.txt": "new\n" }, "tell/part");
	git(at, "update-ref", full, "before");
	// With the list of refs planted.
	const listed = (text) => release(t, { tell: loads }, [['git("for-each-ref", "--format=%(refname) %(objectname)", ...all)', JSON.stringify(text)]]);
	for (const ref of ["origin/main", full]) {
		const got = run(t, listed(`${full} ${git(at, "rev-parse", "HEAD")}\n`), at, against(ref));
		assert.equal(got.code, 2, got.said);
		assert.deepEqual(got.lines, [`rulebook-checks: nothing was judged: GRAGAS_BASE_REF: git reads another commit for ${ref} than ${full} holds: write the commit's full id`]);
	}
	const none = run(t, listed(""), at, against("origin/main"));
	assert.equal(none.code, 2, none.said);
	assert.deepEqual(none.lines, ["rulebook-checks: nothing was judged: GRAGAS_BASE_REF: git finds a commit for origin/main, and no ref of this clone has that very name: write a ref as git for-each-ref lists it, or a commit's full id"]);
});

test("the files of the merge base are git's alone, whatever a place there names", (t) => {
	const outside = folder(t);
	put(outside, { "secret.txt": "secret\n" });
	const settings = { [CONFIG]: configOf({ "tell/part": entry({ places: { up: "../secret.txt", root: join(outside, "secret.txt"), loose: "loose.txt" } }) }) };
	const at = changed(t, { ...settings, ".gitignore": "loose.txt\n", "a.txt": "old\n" }, { "a.txt": "new\n" }, "tell/part");
	put(at, { "loose.txt": "loose\n" });
	const { entries: [{ basePlaces }], base } = told(run(t, release(t, { tell }), at, against("before")));
	assert.equal(basePlaces.up, "../secret.txt");
	for (const path of Object.values(basePlaces)) assert.equal(Object.hasOwn(base.files, path), false, path);
	assert.deepEqual(Object.keys(base.files).sort(), [".gitignore", CONFIG, PIN, "a.txt"].sort());
});

test("a merge base that is the commit itself is said", (t) => {
	const got = run(t, release(t, { tell }), project(t, { "a.txt": "fine\n" }, "tell/part"), against("HEAD"));
	assert.equal(got.lines[0], "rulebook-checks: the merge base of HEAD and HEAD is HEAD itself, so there is no change to compare");
	assert.equal(told(got).base.files["a.txt"], "fine\n");
});

test("what an entry held at the merge base is nothing, not known, or as its config gave it", (t) => {
	const of = release(t, { tell });
	const now = { [PIN]: pin(), [CONFIG]: config("tell/part"), "a.txt": "new\n" };
	const with_ = (held) => ({ [CONFIG]: JSON.stringify({ checks: { "tell/part": held } }) });
	const rows = [
		["the entry is new", { [CONFIG]: config("tell/other") }, {}, {}, undefined],
		["it had no places", with_(entry({ max: 1 })), { max: 1 }, {}, undefined],
		["places of another form", with_(entry({ max: 1, places: { counts: 1 } })), { max: 1 }, null, "has a place counts"],
		["an entry that is no object", with_(1), null, null, "tell/part has no options"],
		["a config that is not JSON", { [CONFIG]: "{" }, null, null, "is not JSON"],
		["a config with no checks", { [CONFIG]: "{}" }, null, null, "holds no checks"],
		["a config that is no text", { [CONFIG]: Buffer.from([0xff]) }, null, null, "is no plain file of text"],
	];
	for (const [name, old, options, places, why] of rows) {
		const got = run(t, of, changed(t, { "a.txt": "old\n", ...old }, now, "tell/part"), against("before"));
		const [held] = told(got).entries;
		assert.deepEqual([held.baseOptions, held.basePlaces], [options, places], `${name}: ${got.said}`);
		assert.equal(got.said.includes("what the entries held at the merge base is not known: "), why !== undefined, `${name}: ${got.said}`);
		if (why !== undefined) assert.ok(got.said.includes(why), `${name}: ${got.said}`);
	}
});

// A check of a count that may not rise, in the file its place names.
const COUNT = `export function check({ entries: [{ entry, places, basePlaces }], files, base }) {
	const none = { findings: [], notJudged: [] };
	if (base === undefined || basePlaces === null) return { ...none, notJudged: [{ entry, reason: "the old count is not known" }] };
	if (basePlaces.counts === undefined) return { ...none, notes: [{ entry, message: "nothing to compare with yet" }] };
	const rose = Number(files[places.counts]) > Number(base.files[basePlaces.counts]);
	return { ...none, findings: rose ? [{ entry, path: places.counts, line: 1, message: "the count rose" }] : [] };
}
`;

test("a first adoption has nothing to compare with, and a config that was moved is not taken for one", (t) => {
	const of = release(t, { count: { "check.mjs": COUNT } });
	const settings = (counts) => configOf({ "count/part": entry({ places: { counts } }) });
	const moved = "tools/checks.json";
	const from = (path) => ({ ...against("before"), args: ["--config", path, "--table", of.table] });
	const note = "rulebook-checks: note count/part nothing to compare with yet";

	// Without a config at the merge base: its other files, those the change takes away, and why it is no first adoption.
	for (const [old, gone, why, place = CONFIG] of [
		[{ "a.txt": "a\n" }, []],
		[{ "a.txt": "a\n", "other.json": "{}", "b.md": "b\n" }, ["b.md"]],
		[{ "a.txt": "a\n", [PIN]: pin([], {}) }, []],
		[{ "a.txt": "a\n", [PIN]: '{"format":1,"other":"lark"}\n' }, []],
		[{ "a.txt": "a\n", [PIN]: pin([], {}), "old/checks.json": "{}" }, [], "it has old/checks.json"],
		[{ "a.txt": "a\n", [PIN]: pin([], {}), "settings.json": "{}" }, ["settings.json"], "settings.json, which it has, is gone"],
		[{ "a.txt": "a\n", [PIN]: Buffer.from([0xff]) }, [], `its ${PIN} can't be read`],
		[{ "a.txt": "a\n", "old/checks.json": "{}" }, [], "it has old/checks.json"],
		[{ "a.txt": "a\n", "checks.json": "{}" }, [], "it has checks.json"],
		[{ "a.txt": "a\n", "settings.json": settings("counts"), counts: "1\n" }, ["settings.json"], "settings.json, which it has, is gone"],
		[{ "a.txt": "a\n", "looks.css": "x\n" }, ["looks.css"], undefined, "tools/checks"],
		[{ "a.txt": "a\n", settings: settings("counts") }, ["settings"], "settings, which it has, is gone", "tools/checks"],
	]) {
		const at = folder(t);
		git(at, "init", "-q");
		git(at, "config", "core.autocrlf", "false");
		put(at, old);
		commit(at);
		git(at, "branch", "before");
		for (const path of gone) rmSync(join(at, path));
		put(at, { [PIN]: pin(), [place]: settings("counts"), counts: "9\n" });
		commit(at);
		const got = run(t, of, at, from(place));
		assert.equal(got.code, why === undefined ? 0 : 1, got.said);
		assert.equal(got.lines.includes(note), why === undefined, got.said);
		assert.equal(got.said.includes("not judged count/part the old count is not known"), why !== undefined, got.said);
		if (why !== undefined) assert.ok(got.said.includes(`it has no ${place}, and ${why}`), got.said);
	}

	const stayed = changed(t, { [CONFIG]: settings("counts"), counts: "1\n" }, { [CONFIG]: settings("elsewhere"), counts: null, elsewhere: "9\n" });
	const rose = run(t, of, stayed, from(CONFIG));
	assert.equal(rose.code, 1, rose.said);
	assert.ok(rose.lines.includes("rulebook-checks: finding count/part elsewhere:1 the count rose"), rose.said);

	for (const [held, why] of [[pin(), "names a publisher of checks"], ["{", "can't be read"]]) {
		const at = changed(t, { [PIN]: held, [CONFIG]: settings("counts"), counts: "1\n" }, { [PIN]: pin(), [CONFIG]: null, [moved]: settings("elsewhere"), counts: null, elsewhere: "9\n" });
		const got = run(t, of, at, from(moved));
		assert.equal(got.code, 1, got.said);
		assert.equal(got.lines.includes(note), false, got.said);
		assert.ok(got.said.includes(`it has no ${moved}, and its ${PIN} ${why}`), got.said);
		assert.ok(got.said.includes("rulebook-checks: not judged count/part the old count is not known"), got.said);
	}
});

test("a note is printed as a finding is, and moves no count and not the exit", (t) => {
	const notes = (message, findings = "[]") => body(`return { findings: ${findings}, notJudged: [], notes: [{ entry, message: ${JSON.stringify(message)} }] };`);
	const at = () => project(t, { "a.txt": "x\n", [PIN]: pin([until("2999-12-31", { in: ["a.txt"] })]) }, "noted/part");
	const quietly = run(t, release(t, { noted: notes("to know\n::error::x ##[error]y") }), at());
	assert.equal(quietly.code, 0, quietly.said);
	assert.equal(quietly.lines[0], "rulebook-checks: note noted/part to know\\u{a}::error::x #\\u{23}[error]y");
	assert.match(quietly.said, /1 entries: 0 findings, 0 not judged; not red: 0 listed, 0 skipped, 0 outside/);

	const red = run(t, release(t, { noted: notes("to know", '[{ entry, path: "b.txt", line: 1, message: "found" }]') }), at());
	assert.equal(red.code, 1, red.said);
	assert.deepEqual(red.lines.slice(0, 2), ["rulebook-checks: finding noted/part b.txt:1 found", "rulebook-checks: note noted/part to know"]);
	assert.match(red.said, /1 entries: 1 findings, 0 not judged/);

	const odd = run(t, release(t, { noted: notes("") }), at());
	assert.equal(odd.code, 1, odd.said);
	assert.ok(odd.said.includes("not judged noted/part the check gave an answer of another form"), odd.said);
});

// A config whose one entry, or each of ids, names these made files.
const names = (made, more, ...ids) => ({ [CONFIG]: configOf(Object.fromEntries((ids.length ? ids : ["tell/part"]).map((id) => [id, entry({ made, ...more })]))) });

test("a check is given the made files its entry names, each with its digest and size, and text where there is text", (t) => {
	const made = { one: "out/one.json", all: "out/all/", big: "out/big.txt", none: "out/none/" };
	const at = project(t, names(made, { made_by: "a tool" }), "tell/part");
	git(at, "branch", "before");
	const big = Buffer.alloc(32 * 1024 * 1024 + 1, "a");
	const held = { "out/one.json": Buffer.from("\ufeff{}\r\n"), "out/all/b.txt": Buffer.from("b\n"), "out/all/in/a.bin": Buffer.from("a\0"), "out/big.txt": big };
	put(at, held);
	mkdirSync(join(at, "out/none"));
	const got = run(t, release(t, { tell }), at, against("before"));
	assert.equal(got.code, 1, got.said);
	const { entries: [given], files } = told(got);
	const of = (path, text) => ({ path, sha256: hex(held[path]), bytes: held[path].length, text });
	assert.deepEqual(given.made, {
		all: { path: "out/all/", files: [of("out/all/b.txt", "b\n"), of("out/all/in/a.bin", null)] },
		big: of("out/big.txt", null),
		none: { path: "out/none/", files: [] },
		one: of("out/one.json", "\ufeff{}\r\n"),
	});
	assert.deepEqual(Object.keys(files).sort(), [PIN, CONFIG], "a made file stands among the tracked ones");
	assert.deepEqual([Object.keys(given.options), given.baseOptions], [["today"], {}]);
});

test("a made file that is missing, tracked or a link is not judged by its name, and its check is not asked", (t) => {
	const of = release(t, { odd: loads });
	const link = (to, path) => (root) => {
		mkdirSync(dirname(join(root, path)), { recursive: true });
		symlinkSync(to, join(root, path));
	};
	const write = (files) => (root) => put(root, files);
	const rows = [
		["missing", "out/a.json", {}, () => {}, "out/a.json is not there"],
		["a missing folder", "out/", {}, () => {}, "out is not there"],
		["tracked", "a.txt", {}, () => {}, "a.txt is tracked by git, and a made file is not"],
		["tracked and gone", "gone.json", { "gone.json": "{}" }, (root) => rmSync(join(root, "gone.json")), "gone.json is tracked by git, and a made file is not", ["--worktree"]],
		["tracked under another case", "report.json", { "Report.json": "{}" }, () => {}, "report.json is tracked by git, and a made file is not"],
		["added and not committed", "new.json", {}, (root) => { put(root, { "new.json": "{}" }); git(root, "add", "new.json"); }, "new.json is tracked by git, and a made file is not"],
		["below a tracked file", "a.txt/b", {}, () => {}, "a.txt/b is tracked by git, and a made file is not"],
		["a folder with a tracked file", "src/", { "src/a": "a\n" }, () => {}, "src/ holds what git tracks, and a made file is not tracked"],
		["a folder where a file is named", "out", {}, write({ "out/a": "a\n" }), "out is not a plain file"],
		["a file where a folder is named", "out/", {}, write({ out: "a\n" }), "out does not lie in plain folders"],
		["a link", "out.json", {}, link("a.txt", "out.json"), "out.json is a link"],
		["a link that leads nowhere", "out.json", {}, link("nowhere", "out.json"), "out.json is a link"],
		["in a folder that is a link", "out/a.json", {}, (root) => { put(root, { "real/a.json": "{}" }); link("real", "out")(root); }, "out/a.json does not lie in plain folders"],
		["a folder that is a link", "out/", {}, (root) => { put(root, { "real/a.json": "{}" }); link("real", "out")(root); }, "out does not lie in plain folders"],
		["a folder that holds a link", "out/", {}, link("../a.txt", "out/a"), "out/a is not a plain file"],
	];
	for (const [name, path, tracked, make, why, more = []] of rows) {
		const at = project(t, { "a.txt": "fine\n", ...names({ report: path }, { level: "warning" }, "odd/part"), ...tracked }, "odd/part");
		make(at);
		const got = run(t, of, at, { args: ["--config", CONFIG, "--table", of.table, ...more] });
		assert.equal(got.code, 1, `${name}: ${got.said}`);
		assert.ok(got.lines.includes(`rulebook-checks: not judged odd/part made.report: ${why}${next("odd/part")}`), `${name}: ${got.said}`);
		assert.equal(got.said.includes("was loaded"), false, `${name}: the check was loaded`);
	}
});

test("an entry that lacks its made file leaves the other entries of its check judged", (t) => {
	const settings = configOf({ "words/bad": entry(), "words/worse": entry({ made: { report: "out.json" } }) });
	const got = run(t, release(t, { words }), project(t, { "a.txt": "BAD\n", [CONFIG]: settings }, "words/bad"));
	assert.equal(got.code, 1, got.said);
	assert.ok(got.lines.includes(FOUND), got.said);
	assert.ok(got.lines.includes(`rulebook-checks: not judged words/worse made.report: out.json is not there${next("words/worse")}`), got.said);
});

test("a made file or folder that changes while it is read is not judged", (t) => {
	const imports = ["writeFileSync } from \"node:fs\";", "writeFileSync, appendFileSync } from \"node:fs\";"];
	const rows = [
		["a file", "out/a", ["bytes = size;", "bytes = size;\n\t\tappendFileSync(join(root, path), \"more\");"], "out/a changed while it was read"],
		["a folder", "out/", ["const read = paths.map(file);", "const read = paths.map(file);\n\t\twriteFileSync(join(root, name, \"b\"), \"\");"], "out/ changed while it was read"],
	];
	for (const [name, path, edit, why] of rows) {
		const at = project(t, names({ report: path }), "tell/part");
		put(at, { "out/a": "a\n" });
		const got = run(t, release(t, { tell }, [imports, edit]), at);
		assert.equal(got.code, 1, `${name}: ${got.said}`);
		assert.deepEqual(got.lines.filter((line) => line.startsWith("rulebook-checks: not judged")), [`rulebook-checks: not judged tell/part made.report: ${why}${next("tell/part")}`], name);
	}
});

test("made files past the bound of all of them end the run, and no check is given a shorter list", (t) => {
	const rows = [
		["files", "out/", ["const MADE_FILES = MOST_FILES;", "const MADE_FILES = 1;"], "out holds more than 1 files"],
		["files named one by one", undefined, ["const MADE_FILES = MOST_FILES;", "const MADE_FILES = 1;"], "the made files are more than 1"],
		["bytes of text", "out/", ["const MADE_BYTES = ALL_BYTES;", "const MADE_BYTES = 3;"], "the made files hold more than 3 bytes of text"],
	];
	for (const [name, path, edit, why] of rows) {
		const at = project(t, names(path === undefined ? { a: "out/a", b: "out/b" } : { report: path }, {}, "odd/part"), "odd/part");
		put(at, { "out/a": "a\n", "out/b": "b\n" });
		const got = run(t, release(t, { odd: loads }, [edit]), at);
		assert.equal(got.code, 2, `${name}: ${got.said}`);
		assert.deepEqual(got.lines, [`rulebook-checks: nothing was judged: ${why}`], name);
	}
});

// The entries of the rows that hold about, as their bindings are written.
const shipped = (check, rule) => JSON.parse(readFileSync(new URL(`../../${check}/bindings/${rule}/binding.json`, import.meta.url), "utf8"));
const SUBJECTS = [
	["supply.licences.1", "licence-exceptions", "licence-exceptions/allowlist", { "package.json": "{}\n" }],
	["supply.licences.2", "licence-exceptions", "licence-exceptions/spdx", { "web/package.json": "{}\n" }],
	["docs.samples.2", "docs", "docs/docs-samples-2-package", { "price/README.md": "# price\n", "price/price.go": "package price\n" }],
	["docs.samples.2", "docs", "docs/docs-samples-2-folder", { "scripts/README.md": "# scripts\n" }],
	["docs.samples.2", "docs", "docs/docs-samples-2-product-order", { "cmd/a/main.go": "package main\n" }],
	["docs.links.3", "docs", "docs/docs-links-3-path", { "a.md": "`no/such.go`\n" }],
	["docs.links.3", "docs", "docs/docs-links-3-claim", { "a.md": "CI runs `no such command`\n" }],
	["docs.links.3", "docs", "docs/docs-links-3-version", { "a.md": "# a\n" }],
];

test("an entry with no tracked file of its subject is named and not red, and with one it is red as before", (t) => {
	for (const [rule, check, id, subject] of SUBJECTS) {
		const { options } = [shipped(check, rule)].flat().find((b) => b.entry === id);
		const own = release(t, { [check]: true });
		const over = (files) => run(t, own, project(t, { [CONFIG]: configOf({ [id]: entry({ rules: [rule], ...options }) }), ...files }));
		const without = over({ "a.txt": "fine\n" });
		assert.equal(without.code, 0, `${id}: ${without.said}`);
		assert.equal(without.lines[0], `rulebook-checks: not here ${id}: ${rule} not judged, as no tracked file is ${options.about.join(" or ")}`, id);
		assert.match(without.said, /1 entries: 0 findings, 0 not judged; .*, 1 not here$/m, id);
		const held = over(subject);
		assert.equal(held.code, 1, `${id}: ${held.said}`);
		assert.equal(held.said.includes("not here"), false, `${id}: ${held.said}`);
	}
});

test("about that is no list of globs ends the run", (t) => {
	for (const about of [[], "a", [""], ["a/**b"], ["../a"], [1], null]) {
		const got = run(t, release(t, { words }), project(t, { [CONFIG]: configOf({ "words/bad": entry({ about }) }) }));
		assert.equal(got.code, 2, `${JSON.stringify(about)}: ${got.said}`);
		assert.match(got.said, /holds no list of globs in about/, JSON.stringify(about));
	}
});

// A check of a report that names the commit it is of, as one that needs the id is written.
const reports = { "check.mjs": `export function check({ entries: [{ entry, made }], commit }) {
	if (commit === undefined) return { findings: [], notJudged: [{ entry, reason: "there is no commit to hold the report to" }] };
	const named = JSON.parse(made.report.text).commit;
	return { findings: named === commit ? [] : [{ entry, path: "report.json", line: 1, message: \`names \${named}\` }], notJudged: [] };
}
` };

test("a check is given the commit that was judged, and none with --worktree", (t) => {
	const of = release(t, { reports });
	const at = project(t, { "a.txt": "fine\n" }, "reports/commit");
	// The report is not tracked here, so that it can name the commit that is checked out: a made file is read from the disk.
	const over = (report, more = []) => {
		put(at, { "report.json": JSON.stringify(report) });
		return run(t, of, at, { args: ["--config", CONFIG, "--table", of.table, ...more] });
	};
	put(at, { [CONFIG]: configOf({ "reports/commit": entry({ made: { report: "report.json" } }) }) });
	commit(at);
	const head = git(at, "rev-parse", "HEAD");
	const same = over({ commit: head });
	assert.equal(same.code, 0, same.said);
	const other = over({ commit: "1".repeat(40) });
	assert.equal(other.code, 1, other.said);
	assert.equal(other.lines[0], `rulebook-checks: finding reports/commit report.json:1 names ${"1".repeat(40)}`);
	const none = over({});
	assert.equal(none.code, 1, none.said);
	assert.equal(none.lines[0], "rulebook-checks: finding reports/commit report.json:1 names undefined");
	const tree = over({ commit: head }, ["--worktree"]);
	assert.equal(tree.code, 1, tree.said);
	assert.match(tree.lines[0], /^rulebook-checks: not judged reports\/commit there is no commit to hold the report to/);
});
