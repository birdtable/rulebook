// The runner as a CI step starts it: what it says and the code it ends with, over a made-up release.
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { spawnSync } from "node:child_process";
import { appendFileSync, chmodSync, cpSync, existsSync, rmSync, symlinkSync } from "node:fs";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { test } from "node:test";
import { CONFIG, PIN, commit, config, folder, git, project, put, release, run } from "./made.mjs";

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
// A check that sends back what it is given or finds, in a form the runner's output does not change.
const sends = "return { findings: [{ entry, path, line: 1, message: Buffer.from(JSON.stringify(seen)).toString(\"base64\") }], notJudged: [] };";
const sent = (line) => JSON.parse(Buffer.from(line.split(" ").at(-1), "base64"));
const next = (id) => `; next: gragas explain rulebook-checks ${id}`;
const FOUND = "rulebook-checks: finding words/bad a.txt:1 holds the word";
// The line that says an entry of a whole check is not judged, and why.
const nothing = (id, why) => `rulebook-checks: not judged ${id} the check gave nothing: ${why}${next(id)}`;

test("a commit with nothing to find ends 0 and is named in the last line", (t) => {
	const at = project(t, { "a.txt": "fine\n" }, "words/bad");
	const got = run(t, release(t, { words }), at);
	assert.equal(got.code, 0, got.said);
	assert.equal(got.lines.at(-1), `rulebook-checks: judged: the commit ${git(at, "rev-parse", "HEAD")}`);
	assert.ok(got.lines.includes("rulebook-checks: 3 tracked files, 1 entries: 0 findings, 0 not judged"), got.said);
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
	const seen = sent(got.lines[0]);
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
	const { entries, files, sha256, links, submodules } = sent(got.lines[0]);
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
	assert.deepEqual(sent(got.lines[0]), [null, hex(to), { away: to }]);
});

test("a command line, a config or a pin that can't be taken ends 2, and no check is loaded", (t) => {
	const of = release(t, { odd: loads });
	const whole = ["--config", CONFIG, "--table", of.table];
	const entry = (id, options) => ({ [CONFIG]: JSON.stringify({ checks: { [id]: options } }) });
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
		["a config with another key", { [CONFIG]: '{"checks":{"odd/part":{}},"more":1}' }, whole],
		["an entry of another form", entry("odd/part/more", {}), whole],
		["an entry that leaves its folder", entry("../odd", {}), whole],
		["an entry that sets the day", entry("odd/part", { today: "2020-01-01" }), whole],
		["an entry with places", entry("odd/part", { places: {} }), whole],
		["an entry with made files", entry("odd/part", { made: {} }), whole],
		["a pin that is not JSON", { [PIN]: "{" }, whole],
		["a pin whose publishers are no list", { [PIN]: '{"publishers":"acme"}' }, whole],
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
	const at = (pin) => project(t, { "a.txt": "BAD\n", ...pin }, "odd/part");
	const rows = [
		["a publisher the pin does not name", () => {}, { [PIN]: '{"publishers":["other"]}' }, /a publisher \.gragas\/pin\.json does not name/],
		["a pin with no publisher", () => {}, { [PIN]: "{}" }, /a publisher \.gragas\/pin\.json does not name/],
		["a changed file", (dir) => appendFileSync(join(dir, "check.mjs"), "\n"), {}, /does not hold the files its row/],
		["a file too many", (dir) => put(dir, { "more.mjs": "" }), {}, /does not hold the files its row/],
		["a file too few", (dir) => rmSync(join(dir, "note.txt")), {}, /does not hold the files its row/],
		["a link in its folder", (dir) => symlinkSync("note.txt", join(dir, "more.txt")), {}, /is not a plain file/],
	];
	for (const [name, change, pin, want] of rows) {
		const of = release(t, { odd: { ...loads, "note.txt": "a\n" } });
		change(join(of.root, "checkers/odd"));
		const got = run(t, of, at(pin));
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
		["the pin", PIN, '{"publishers":["acme"]}'],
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
