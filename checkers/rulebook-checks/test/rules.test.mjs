// What the config and the waivers file say of a finding, by the rows gragas's own tests hold its Go code to:
// internal/pathglob/pathglob_test.go, internal/core/project/waiver_covers_test.go and applies_test.go, as of gragas
// commit aa1eaa3f552f083cd3f7149fb95b88d4da2c7b3e. A row that changes there changes here.
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { test } from "node:test";
import { LEVELS, OURS, Stop, inside, isDay, isGlob, matches, misses, reaches, termsOf, waiversOf, weighed, wholeProject } from "../rules.mjs";

const TODAY = "2026-12-24";

test("a glob has *, ? and ** only, matched case exact", () => {
	for (const [glob, path, want] of [
		["c.json", "C.JSON", false],
		["*.json", "a.json", true],
		["*.json", "ab.json", true],
		["*.json", "x/a.json", false],
		["a?.json", "ab.json", true],
		["a?.json", "a.json", false],
		["**/a.json", "a.json", true],
		["**/a.json", "x/a.json", true],
		["**/a.json", "x/y/a.json", true],
		["x/*", "x/a.json", true],
		["x/*", "x/y/a.json", false],
		["z/**/*.json", "z/a.json", true],
		["o/**/*.json", "o/x/a.json", true],
		["w/**/*.json", "w/x/y/a.json", true],
		["q/a?b.json", "q/a/b.json", false],
		["t/*", "t/.x", true],
		["*.toml", "a.json", false],
		["**/go.mod", "go.mod", true],
		["**/go.mod", "svc/api/go.mod", true],
		["*.go", "a/b/c.go", false],
		["**/*.go", "a/b/c.go", true],
		["**/*.go", "c.go", true],
		["a/**", "a/b/c", true],
		["a/**", "a", true],
		["a/**", "ab/c", false],
		// The root and a folder.
		["*", "", false],
		["?", "", false],
		["**", "", true],
		["**/**", "", true],
		["gen", "", false],
		["gen*/**", "gen", true],
		["gen*/**", "gen/x/y.go", true],
		["gen*/**", "other", false],
		["**/gen/**", "gen", true],
		["*.journal", "a.journal", true],
		// Not among gragas's rows: ? is one character, not one half of a pair, and every other sign is itself.
		["?.ts", "\u{1f600}.ts", true],
		["a+(b).ts", "a+(b).ts", true],
		["a.ts", "abts", false],
	]) assert.equal(matches(glob, path), want, `${glob} over ${JSON.stringify(path)}`);
});

test("a glob outside the grammar is none, and matches nothing", () => {
	for (const glob of ["", "[ab].json", "{a,b}.json", "x/a\\.json", "**.json", "x/a**", "q/a**b.json", "a//b", "/a", "a/", "//"]) {
		assert.equal(isGlob(glob), false, glob);
		for (const path of ["", "a", glob]) assert.equal(matches(glob, path), false, glob);
	}
});

test("a glob of many stars ends at once", () => {
	const long = "a".repeat(200);
	const deep = `${"a/".repeat(40)}c`;
	const stars = "*a".repeat(16);
	const doubles = "**/a/".repeat(12);
	assert.deepEqual([matches(`${stars}b`, long), matches(stars, long), matches(`${doubles}b`, deep), matches(`${doubles}c`, deep)], [false, true, false, true]);
});

const waiver = (more) => ({ id: "w-1", rule: "go.err.1", path: "a/b.go", state: "active", expiry: TODAY, ...more });

test("a waiver clears a finding only of its rule, under its path, until its day", () => {
	for (const [name, more, rule, file, want] of [
		["the file itself, on its last day", {}, "go.err.1", "a/b.go", ""],
		["a folder above it", { path: "internal/legacy" }, "go.err.1", "internal/legacy/a.go", ""],
		["a folder with the same beginning", { path: "internal/legacy" }, "go.err.1", "internal/legacy2/a.go", "another path"],
		["a pattern", { path: "**/*_gen.go" }, "go.err.1", "a/b_gen.go", ""],
		["a pattern that does not match", { path: "*.go" }, "go.err.1", "a/b.go", "another path"],
		["another rule", {}, "go.err.2", "a/b.go", "another rule"],
		["one past its day", { expiry: "2026-12-23" }, "go.err.1", "a/b.go", "expired"],
		["a closed one", { state: "closed" }, "go.err.1", "a/b.go", "not open"],
		["the whole project", { path: "**" }, "go.err.1", "a/b.go", ""],
		["no file, the whole project", { path: "**/*" }, "go.err.1", "", ""],
		["no file, one path", { path: "a" }, "go.err.1", "", "another path"],
		["a path with brackets is a name", { path: "app/[id]" }, "go.err.1", "app/[id]/page.tsx", ""],
		["brackets are no class", { path: "app/[id]" }, "go.err.1", "app/i/page.tsx", "another path"],
		// Not among gragas's rows.
		["one marked expired before its day", { state: "expired", expiry: "2099-01-01" }, "go.err.1", "a/b.go", "expired"],
		["an orphaned one", { state: "orphaned" }, "go.err.1", "a/b.go", "not open"],
		["old is not older", { path: "old" }, "go.err.1", "older/a.ts", "another path"],
	]) assert.equal(misses(waiver(more), rule, file, TODAY), want, name);
	for (const expiry of ["2026-12-23", TODAY]) assert.equal(misses(waiver({ expiry }), "go.err.1", "a/b.go", ""), "no day", expiry);
});

test("a path takes in the whole project only by . or by ** with one star beside it at most", () => {
	const want = { ".": true, "**": true, "**/*": true, "*/**": true, "**/?*": true, "?*/**": true, "*": false, "*/*/**": false, "a/**": false, "**/***": false };
	assert.deepEqual(Object.fromEntries(Object.keys(want).map((path) => [path, wholeProject(path)])), want);
});

test("a list of globs reaches a file by its own path or by the folder that holds it", () => {
	for (const [globs, file, want] of [
		[["svc/*"], "svc/api/x.go", true],
		[["svc/*"], "lib/x.go", false],
		[["tools/*"], "tools/gen/x.go", true],
		[["tools/*"], "cmd/gen/x.go", false],
		// Not among gragas's rows.
		[["tools"], "tools/x.go", true],
		[["tools"], "tools/gen/x.go", false],
		[["*"], "x.go", true],
		[["**"], "x.go", true],
		[["gen"], "x.go", false],
		[[], "x.go", false],
	]) assert.equal(reaches(globs, file), want, `${globs} over ${file}`);
});

const terms = (more) => ({ rules: ["go.err.1"], level: "error", files: [], exempt: [], ...more });

test("a finding is held to the project first, then to files and exempt, then to the waivers, then to the level", () => {
	const whole = waiver({ path: "**" });
	const second = waiver({ id: "w-2", rule: "go.err.2" });
	const two = { rules: ["go.err.1", "go.err.2"] };
	for (const [name, path, more, waivers, as, ids] of [
		["nothing lifts it", "a/b.go", {}, [], "finding"],
		["a warning", "a/b.go", { level: "warning" }, [], "listed"],
		["an info", "a/b.go", { level: "info" }, [], "listed"],
		["a waiver", "a/b.go", {}, [waiver()], "waived", ["w-1"]],
		["a waiver of another rule", "a/b.go", {}, [second], "finding"],
		["two rules, one waiver", "a/b.go", two, [whole], "finding"],
		["two rules, a waiver each", "a/b.go", two, [second, whole], "waived", ["w-1", "w-2"]],
		["a waived warning", "a/b.go", { level: "warning" }, [whole], "waived", ["w-1"]],
		["not in files", "a/b.go", { files: ["web/**"] }, [], "outside"],
		["in files", "a/b.go", { files: ["web/**", "a/*"] }, [], "finding"],
		["in exempt", "a/b.go", { exempt: ["a/b.go"] }, [], "outside"],
		["its folder in exempt", "a/b.go", { exempt: ["a"] }, [], "outside"],
		["in files and in exempt", "a/b.go", { files: ["a/*"], exempt: ["a/*"] }, [], "outside"],
		["in exempt and waived", "a/b.go", { exempt: ["a"] }, [whole], "outside"],
		["at the root, its folder in exempt", "b.go", { exempt: ["**"] }, [], "outside"],
		["a path out of the project, under a waiver of the whole", "../b.go", {}, [whole], "finding"],
		["a path out of the project, not in files", "a/../../b.go", { files: ["web/**"] }, [], "finding"],
		["a path out of the project, in exempt", "../b.go", { exempt: ["**"] }, [], "finding"],
		["a path out of the project, of a warning", "/etc/b.go", { level: "warning" }, [], "finding"],
	]) {
		const got = weighed(path, terms(more), waivers, TODAY);
		assert.equal(got.as, as, name);
		assert.deepEqual(got.by?.map((w) => w.id), ids, name);
	}
});

test("a waiver that has run out is named with the finding it would have cleared", () => {
	const late = (...waivers) => weighed("a/b.go", terms(), waivers, TODAY).late.map((w) => w.id);
	const past = { expiry: "2026-12-23" };
	assert.deepEqual(late(waiver(past), waiver({ id: "w-2", state: "expired" })), ["w-1", "w-2"]);
	assert.deepEqual(late(waiver({ ...past, rule: "go.err.2" }), waiver({ ...past, path: "c" }), waiver({ ...past, state: "closed" })), []);
});

test("a path is inside only in the one spelling git uses", () => {
	for (const path of ["a", "a/b.go", ".gragas/pin.json", "a b/c", "..a/b"]) assert.equal(inside(path), true, path);
	for (const path of ["", ".", "..", "../a", "a/../b", "a//b", "/a", "a/", "a\\b", "c:a", "a\nb", ".git/config", "a/.GIT/b", undefined]) assert.equal(inside(path), false, String(path));
});

const LINE = { created: { when: "2026-11-01", who: "a-team" }, expiry: "2027-03-01", format: 1, id: "w-1", kind: "planned-fix", owner: "a-team", path: "a/b.go", reason: "A reason.", rule: "go.err.1", state: "active" };
const lines = (...some) => some.map((one) => `${JSON.stringify(one)}\n`).join("");

test("a waivers file is read whole", () => {
	assert.deepEqual(waiversOf("", "f"), []);
	const want = { id: "w-1", rule: "go.err.1", path: "a/b.go", state: "active", expiry: "2027-03-01" };
	assert.deepEqual(waiversOf(lines(LINE, { ...LINE, id: "w-2" }), "f"), [want, { ...want, id: "w-2" }]);
	assert.deepEqual(waiversOf(JSON.stringify(LINE), "f"), [want]);
});

test("a waivers file with one line that can't be read ends the run, and names the line", () => {
	const without = (name) => Object.fromEntries(Object.entries(LINE).filter(([key]) => key !== name));
	const good = lines({ ...LINE, id: "w-0" });
	for (const [name, line] of [
		["no JSON", "{\n"],
		["an empty line", "\n"],
		["a list", "[]\n"],
		["null", "null\n"],
		["the format 2", lines({ ...LINE, format: 2 })],
		["the format as a word", lines({ ...LINE, format: "1" })],
		["an id written twice", lines({ ...LINE, id: "w-0" })],
		["a rule that is a list", lines({ ...LINE, rule: ["go.err.1"] })],
		["an empty path", lines({ ...LINE, path: "" })],
		["another state", lines({ ...LINE, state: "open" })],
		["a day with one digit", lines({ ...LINE, expiry: "2027-1-1" })],
		["a year", lines({ ...LINE, expiry: "9999" })],
		["a day no month has", lines({ ...LINE, expiry: "2027-02-30" })],
		...["format", "id", "rule", "path", "state", "expiry"].map((member) => [`no ${member}`, lines(without(member))]),
	]) assert.throws(() => waiversOf(good + line, "f"), (e) => e instanceof Stop && e.message.startsWith("f:2: "), name);
});

test("a waiver line as gragas writes it is read, whatever its reason holds", () => {
	// The text as gragas's canonical writer gives it: <, & and U+2028 as they are, the quote and the tab escaped.
	const line = `{"created":{"when":"2026-11-01","who":"a-team"},"expiry":"2027-03-01","format":1,"id":"w-1","kind":"planned-fix","owner":"a-team","path":"a/b.go","reason":"a < b && \\"c\\"\\t\u2028\u00e9","rule":"go.err.1","state":"active"}\n`;
	assert.deepEqual(waiversOf(line, "f").map(({ id }) => id), ["w-1"]);
	assert.equal(JSON.parse(line).reason, 'a < b && "c"\t\u2028\u00e9');
});

test("a waiver line in another form than the one is refused, and the refusal says how to write it", () => {
	const good = lines({ ...LINE, id: "w-0" });
	const said = "f:2: the line is not in the one form this program reads: write it as one JSON object with no space outside its strings, each member once, no escape JSON can do without, and an LF at its end";
	for (const [name, line] of [
		["a space after a colon", lines(LINE).replace('"path":', '"path": ')],
		["a line end of two characters", lines(LINE).replace("\n", "\r\n")],
		["a member written twice", lines(LINE).replace('"path":', '"path":"**","path":')],
		["a letter written as an escape", lines(LINE).replace('"path"', '"\\u0070ath"')],
	]) {
		assert.notEqual(line, lines(LINE), name);
		assert.throws(() => waiversOf(good + line, "f"), (e) => e instanceof Stop && e.message === said, name);
	}
});

test("a day is a real one, written YYYY-MM-DD", () => {
	for (const day of [TODAY, "2028-02-29"]) assert.equal(isDay(day), true, day);
	for (const day of ["", "9999", "2027-1-1", "2027-02-29", "2027-13-01", "2027-01-01T00:00:00Z", 20270101, undefined]) assert.equal(isDay(day), false, String(day));
});

test("an entry holds its four members, each in its form, and its check is given none of them", () => {
	const got = termsOf("a/b", { ...terms({ files: ["web/**"], exempt: ["web/gen"] }), words: ["x"] });
	assert.deepEqual(got, { terms: terms({ files: ["web/**"], exempt: ["web/gen"] }), options: { words: ["x"] } });
	for (const level of LEVELS) assert.equal(termsOf("a/b", terms({ level })).terms.level, level);
	const without = (name) => Object.fromEntries(Object.entries(terms()).filter(([key]) => key !== name));
	for (const [name, held] of [
		...OURS.map((member) => [`no ${member}`, without(member)]),
		["no rule", terms({ rules: [] })],
		["a rule that is no word", terms({ rules: [1] })],
		["a rule twice", terms({ rules: ["go.err.1", "go.err.1"] })],
		["rules as a word", terms({ rules: "go.err.1" })],
		["the level off", terms({ level: "off" })],
		["files as a word", terms({ files: "web/**" })],
		["exempt as a word", terms({ exempt: "web/**" })],
		["a glob with a class in files", terms({ files: ["[ab].ts"] })],
		["a glob with a choice in exempt", terms({ exempt: ["{a,b}/**"] })],
		["a glob that is no word", terms({ files: [1] })],
		["a glob that leaves the project", terms({ files: ["../a"] })],
		["a glob of the folder it stands in", terms({ exempt: ["./a"] })],
	]) assert.throws(() => termsOf("a/b", held), (e) => e instanceof Stop && e.message.startsWith("the config: a/b "), name);
});

// The checks' own folders: a checker with an input.mjs is one this program runs.
const root = fileURLToPath(new URL("../..", import.meta.url));
const names = OURS.join("|");
const READS = new RegExp(`\\b(?:options|set)\\s*\\??\\.\\s*(?:${names})\\b|\\b(?:options|set)\\s*(?:\\?\\.)?\\[\\s*["'\`](?:${names})["'\`]|\\{[^{}]*\\b(?:${names})\\b[^{}]*\\}\\s*=\\s*(?:options|set)\\b|DEFAULTS = (?=\\{)(?:(?!\\n\\};?\\n)[^])*?[\\n{,]\\s*["']?(?:${names})["']?\\s*:`);

test("no check has an option by the name of one of the four", () => {
	for (const text of ["options?.files", "set.level", 'set["exempt"]', "const { rules } = options", "const DEFAULTS = {\n\ta: 1,\n\tfiles: [],\n};\n", 'const DEFAULTS = { "level": 1 };\n']) assert.match(text, READS);
	for (const text of ["places?.files", "input.files", "set.filesOf", "const DEFAULTS = {\n\ta: 1,\n};\nconst x = {\n\tfiles: 1,\n};\n"]) assert.doesNotMatch(text, READS);
	const checkers = readdirSync(root, { withFileTypes: true }).filter((e) => e.isDirectory() && readdirSync(join(root, e.name)).includes("input.mjs"));
	assert.ok(checkers.length > 15, `${checkers.length} checkers were found`);
	for (const { name } of checkers) {
		for (const file of readdirSync(join(root, name)).filter((f) => f.endsWith(".mjs"))) assert.doesNotMatch(readFileSync(join(root, name, file), "utf8"), READS, `${name}/${file}`);
	}
});
