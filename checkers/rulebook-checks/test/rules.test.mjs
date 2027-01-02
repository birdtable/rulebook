// What the config and the pin say of a finding, by the rows gragas's own tests hold its Go code to:
// internal/pathglob/pathglob_test.go, and skip_covers_test.go, skip_alias_test.go, pin_layout_test.go,
// pin_skip_refusals_test.go, pin_writable_test.go and applies_test.go in internal/core/project, as of gragas commit
// 6a00c2a3a6d664fa889587b324412dcf9c40e123. A row that changes there changes here.
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { test } from "node:test";
import { LEVELS, ORDINARY, OURS, STRICT, Stop, inside, isDay, isGlob, isStrict, matches, mayHaveRun, misses, pinOf, placesFault, reaches, refFault, termsOf, weighed, wellFormed } from "../rules.mjs";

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

const LAST = "2027-01-31";
const skip = (more) => ({ n: 1, rule: "go.a.1", in: ["a/b"], until: LAST, ...more });
const WHOLE = { in: undefined, until: undefined };

test("TestASkipClearsItsRuleInItsFoldersToItsDay", () => {
	for (const [name, more, rule, file, today, want] of [
		["on the last day", {}, "go.a.1", "a/b/c.go", LAST, ""],
		["the folder itself", {}, "go.a.1", "a/b", LAST, ""],
		["the day after", {}, "go.a.1", "a/b/c.go", "2027-02-01", "ended"],
		["no date", {}, "go.a.1", "a/b/c.go", "", "no day"],
		["another rule", {}, "go.a.2", "a/b/c.go", LAST, "another rule"],
		["the same beginning", {}, "go.a.1", "a/bc.go", LAST, "another path"],
		["no file", {}, "go.a.1", "", LAST, "another path"],
		["the whole project, no until, no date", WHOLE, "go.a.1", "x.go", "", ""],
		["brackets are a name", { in: ["app/[id]"] }, "go.a.1", "app/[id]/page.tsx", LAST, ""],
		["brackets are no class", { in: ["app/[id]"] }, "go.a.1", "app/i/page.tsx", LAST, "another path"],
		// Not among gragas's rows.
		["another case", {}, "go.a.1", "A/b/c.go", LAST, "another path"],
		["the second place", { in: ["x", "a/b"] }, "go.a.1", "a/b/c.go", LAST, ""],
	]) assert.equal(misses(skip(more), rule, file, today), want, name);
});

test("TestASkipClearsItsRuleInItsFoldersToItsDay, a file that runs or skips a check", () => {
	const strict = "gate-steps/module-sums";
	const file = ".github/workflows/ci.yml";
	const two = ["go.a.1", "go.a.2"];
	for (const [name, skips, rules, as, wide] of [
		["named, with until", [skip({ in: [file] })], ["go.a.1"], "skipped"],
		["a folder above it", [skip({ in: [".github"] })], ["go.a.1"], "finding", [1]],
		["named, no until", [skip({ in: [file], until: undefined })], ["go.a.1"], "finding", [1]],
		["the whole project", [skip(WHOLE)], ["go.a.1"], "finding", [1]],
		["another rule", [skip({ in: [file], rule: "go.a.2" })], ["go.a.1"], "finding", []],
		// Not among gragas's rows.
		["two rules, one dated line and one wide", [skip({ in: [file] }), skip({ ...WHOLE, n: 2, rule: "go.a.2" })], two, "finding", [2]],
		["two rules, a dated line each", [skip({ in: [file] }), skip({ in: [file], n: 2, rule: "go.a.2" })], two, "skipped"],
	]) {
		const got = weighed(strict, file, terms({ rules }), skips, LAST);
		assert.equal(got.as, as, name);
		assert.deepEqual(got.wide?.map(({ n }) => n), wide, name);
	}
	assert.equal(weighed("gate-steps/new", file, terms({ rules: ["go.a.1"] }), [skip(WHOLE)], LAST).as, "finding", "a part in neither column");
});

test("TestASkipByAnAliasIsOfTheRuleThatCarriesIt: here an alias is not resolved, and the finding stays red", () => {
	for (const rule of ["go.old", "go.typo"]) assert.equal(weighed(ORDINARY[0], "a.go", terms({ rules: ["go.new"] }), [skip({ ...WHOLE, rule })], LAST).as, "finding", rule);
});

const bindings = readdirSync(new URL("../../../rulebook/", import.meta.url), { recursive: true, withFileTypes: true })
	.filter((e) => e.isFile() && e.name.endsWith(".jsonl"))
	.flatMap((e) => readFileSync(join(e.parentPath, e.name), "utf8").split("\n").filter((row) => row !== ""))
	.flatMap((row) => JSON.parse(row).bindings ?? [])
	.filter((b) => b.tool === "rulebook-checks")
	.map((b) => b.entry);

test("every part a rule binds stands in one of the two columns", () => {
	assert.ok(bindings.length >= 20, `${bindings.length} bindings were found`);
	for (const id of bindings) assert.equal(STRICT.some((glob) => matches(glob, id)) + ORDINARY.includes(id), 1, id);
	for (const id of ORDINARY) {
		assert.ok(bindings.includes(id), `${id} is ordinary, and no rule binds it`);
		assert.equal(isStrict(id), false, id);
	}
	for (const id of ["project-config/web-budget", "gate-steps/vet-32-bit", "stylesheets/new", ""]) assert.equal(isStrict(id), true, id);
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

test("a finding is held to the project first, then to files and exempt, then to the skips, then to the level", () => {
	const one = skip({ rule: "go.err.1", in: ["a/b.go"] });
	const whole = skip({ ...WHOLE, rule: "go.err.1" });
	const second = skip({ n: 2, rule: "go.err.2", in: ["a"] });
	const two = { rules: ["go.err.1", "go.err.2"] };
	for (const [name, path, more, skips, as, by] of [
		["nothing lifts it", "a/b.go", {}, [], "finding"],
		["a warning", "a/b.go", { level: "warning" }, [], "listed"],
		["an info", "a/b.go", { level: "info" }, [], "listed"],
		["a skip", "a/b.go", {}, [one], "skipped", [1]],
		["a skip of another rule", "a/b.go", {}, [second], "finding"],
		["two rules, one skip", "a/b.go", two, [whole], "finding"],
		["two rules, a skip each", "a/b.go", two, [second, whole], "skipped", [1, 2]],
		["a skipped warning", "a/b.go", { level: "warning" }, [whole], "skipped", [1]],
		["not in files", "a/b.go", { files: ["web/**"] }, [], "outside"],
		["in files", "a/b.go", { files: ["web/**", "a/*"] }, [], "finding"],
		["in exempt", "a/b.go", { exempt: ["a/b.go"] }, [], "outside"],
		["its folder in exempt", "a/b.go", { exempt: ["a"] }, [], "outside"],
		["in files and in exempt", "a/b.go", { files: ["a/*"], exempt: ["a/*"] }, [], "outside"],
		["in exempt and skipped", "a/b.go", { exempt: ["a"] }, [whole], "outside"],
		["at the root, its folder in exempt", "b.go", { exempt: ["**"] }, [], "outside"],
		["a path out of the project, under a skip of the whole", "../b.go", {}, [whole], "finding"],
		["a path out of the project, not in files", "a/../../b.go", { files: ["web/**"] }, [], "finding"],
		["a path out of the project, in exempt", "../b.go", { exempt: ["**"] }, [], "finding"],
		["a path out of the project, of a warning", "/etc/b.go", { level: "warning" }, [], "finding"],
	]) {
		const got = weighed(ORDINARY[0], path, terms(more), skips, TODAY);
		assert.equal(got.as, as, name);
		assert.deepEqual(got.by?.map(({ n }) => n), by, name);
	}
});

test("a skip that has ended is named with the finding it would have cleared", () => {
	const late = (id, ...skips) => weighed(id, "a/b.go", terms(), skips, TODAY).late.map(({ n }) => n);
	const past = { rule: "go.err.1", in: ["a"], until: "2026-12-23" };
	assert.deepEqual(late(ORDINARY[0], skip(past), skip({ ...past, n: 2, in: undefined })), [1, 2]);
	assert.deepEqual(late(ORDINARY[0], skip({ ...past, rule: "go.err.2" }), skip({ ...past, in: ["c"] })), []);
	assert.deepEqual(late("gate-steps/module-sums", skip(past), skip({ ...past, n: 2, in: ["a/b.go"] })), [2]);
});

test("a path is inside only in the one spelling git uses", () => {
	for (const path of ["a", "a/b.go", ".gragas/pin.json", "a b/c", "..a/b"]) assert.equal(inside(path), true, path);
	for (const path of ["", ".", "..", "../a", "a/../b", "a//b", "/a", "a/", "a\\b", "c:a", "a\nb", ".git/config", "a/.GIT/b", undefined]) assert.equal(inside(path), false, String(path));
});

const PIN = { format: 1, rulebooks: [{ name: "lark", source: "npm", version: "1.2.3", publishers: ["@a-team", "b.c"] }], tags: ["go"] };
const withSkip = (list) => JSON.stringify({ ...PIN, skip: list });
const withEntry = (more) => JSON.stringify({ ...PIN, rulebooks: [{ ...PIN.rulebooks[0], ...more }] });
const refused = (text, name, begins = "f ") => assert.throws(() => pinOf(text, "f"), (e) => e instanceof Stop && e.message.startsWith(begins), name);
const DATED = { rule: "go.a.1", in: ["a/b", "c.go"], reason: "A reason.", until: LAST, owner: "a-team", approved_by: "lead", review_by: "2027-01-01" };

test("TestASkipIsReadAndRefusedAtItsLine", () => {
	assert.deepEqual(pinOf(withSkip([{ rule: "go.a.1", reason: "r" }, DATED]), "f"), {
		publishers: ["@a-team", "b.c"],
		skips: [{ n: 1, rule: "go.a.1", in: undefined, until: undefined }, { n: 2, rule: "go.a.1", in: ["a/b", "c.go"], until: LAST }],
	});
	const without = (name) => Object.fromEntries(Object.entries(DATED).filter(([key]) => key !== name));
	for (const [name, line] of [
		["a string for a line", "go.a.1"],
		["no until and no reason", { rule: "go.a.1" }],
		["no rule", without("rule")],
		["expiry", { ...DATED, expiry: LAST }],
		["a blank rule", { ...DATED, rule: " " }],
		["a day no month has", { ...DATED, until: "2027-02-30" }],
		["until without owner", without("owner")],
		["until without reason", without("reason")],
		["in empty", { ...DATED, in: [] }],
		["in out of the project", { ...DATED, in: ["../b"] }],
		["a folder twice", { ...DATED, in: ["b", "b"] }],
		// Not among gragas's rows.
		["null", null],
		["a list", []],
		["a review_by that is no day", { ...DATED, review_by: "soon" }],
		["an owner that is no text", { ...DATED, owner: 1 }],
		["a blank approver", { ...DATED, approved_by: "\u00a0\u3000" }],
		["a blank reason and no until", { rule: "go.a.1", reason: "" }],
		["in as a word", { ...DATED, in: "a" }],
		["in with a number", { ...DATED, in: [1] }],
	]) refused(withSkip([{ rule: "go.b.1", reason: "r" }, line]), name, "skip 2 of f ");
});

test("TestASkipLineTheReaderRefuses", () => {
	for (const [name, line] of [
		["an escape sequence in reason", { ...DATED, reason: "a\u001b[31m" }],
		["a line end in owner", { ...DATED, owner: "a\nb" }],
		["a line end in in", { ...DATED, in: ["a\nb"] }],
		["until soon", { ...DATED, until: "soon" }],
		["in of .", { ...DATED, in: ["."] }],
		["in of /x", { ...DATED, in: ["/x"] }],
		// Not among gragas's rows.
		["in of x/", { ...DATED, in: ["x/"] }],
		["in with an empty step", { ...DATED, in: ["a//b"] }],
		["in with a step of .", { ...DATED, in: ["a/./b"] }],
		["in empty text", { ...DATED, in: [""] }],
		// Lines of a tag.
		["neither a rule nor a tag", { reason: "why" }],
		["a rule and a tag", { rule: "a.b.1", tag: "part:supply", reason: "why" }],
		["a tag with no reason", { tag: "part:supply" }],
		["a tag with a blank reason", { tag: "part:supply", reason: " " }],
		["a tag of no dimension", { tag: "supply", reason: "why" }],
		["a tag of no name", { tag: "part: ", reason: "why" }],
		["a tag after a space", { tag: " part:supply", reason: "why" }],
		["a tag that is no string", { tag: 3, reason: "why" }],
		["a tag's until with no owner", { tag: "part:supply", reason: "why", until: LAST }],
	]) refused(withSkip([line]), name, "skip 1 of f ");
	refused(withSkip({ rule: "go.a.1" }), "skip is no list");
	assert.deepEqual(pinOf(withSkip([]), "f").skips, []);
	assert.deepEqual(pinOf(JSON.stringify(PIN), "f").skips, []);
});

test("A line of skip of a tag is of no rule", () => {
	const [line] = pinOf(withSkip([{ tag: "part:supply", reason: "why" }]), "f").skips;
	for (const rule of ["a.b.1", "part:supply"]) assert.equal(misses(line, rule, "tools", TODAY), "another rule", rule);
});

test("each member gragas takes in a pin is taken, and no other", () => {
	for (const [name, value] of [
		["level", [{ for: "go.a.1", is: "warning", reason: "r" }]],
		["change", []],
		["same", []],
		["prefer", []],
		["require", []],
		["not_our_renderings", []],
		["own", []],
		["name", "app"],
		["private", true],
	]) assert.deepEqual(pinOf(JSON.stringify({ ...PIN, [name]: value }), "f").skips, [], name);
	refused(JSON.stringify({ ...PIN, privat: true }), "a member gragas does not know");
});

test("A line of skip of a subject is read, and clears nothing here", () => {
	const [line] = pinOf(withSkip([{ subject: "security", reason: "why" }]), "f").skips;
	for (const rule of ["a.b.1", "security"]) assert.equal(misses(line, rule, "tools", TODAY), "another rule", rule);
	for (const [name, held] of [
		["a subject and a rule", { subject: "security", rule: "a.b.1", reason: "why" }],
		["a subject and a tag", { subject: "security", tag: "part:supply", reason: "why" }],
		["a subject with no reason", { subject: "security" }],
		["a blank subject", { subject: " ", reason: "why" }],
		["a subject's until with no owner", { subject: "security", reason: "why", until: LAST }],
	]) refused(withSkip([held]), name, "skip 1 of f ");
});

test("TestEveryRulebookEntryIsRead", () => {
	const web = { name: "web", version: "2.1.0", source: "https://example.com/web.git", publishers: ["@oak"], take: [{ subject: "security" }] };
	const two = (more) => JSON.stringify({ ...PIN, rulebooks: [PIN.rulebooks[0], { ...web, ...more }] });
	assert.deepEqual(pinOf(two(), "f").publishers, ["@a-team", "b.c"]);
	for (const [name, more] of [
		["the first's name again", { name: "lark" }],
		["places", { places: { bus: "n" } }],
		["no version", { version: undefined, publishers: undefined }],
		["no source", { source: undefined }],
		["publishers out of form", { publishers: ["A"] }],
	]) refused(two(more), name, "f has an entry of rulebooks that ");
});

test("TestASkipNamesFoldersAndNoPatternsAndAnOddOneItsOwnLine", () => {
	for (const place of ["gen/**", "*.go", "a?", "a\\b", " gen", "gen ", "c:a"]) refused(withSkip([{ rule: "go.a.1", in: [place] }]), place, "skip 1 of f ");
	// Go's space has no U+FEFF, and .git is a name like any other there.
	for (const place of ["app/[id]", "{x}", "\ufeffa", "a..b/.c", ".git"]) assert.deepEqual(pinOf(withSkip([{ rule: "go.a.1", in: [place], reason: "r" }]), "f").skips[0].in, [place]);
});

test("a member written twice is refused at every depth, whatever its escapes", () => {
	const good = withSkip([DATED]);
	for (const [name, from, to] of [
		["at the top", '"format":1', '"format":1,"format":1'],
		["at the top, by an escape", '"skip":', '"\\u0073kip":[],"skip":'],
		["in the entry", '"source":', '"source":"x","source":'],
		["in the entry, by an escape", '"publishers":', '"publisher\\u0073":["z"],"publishers":'],
		["in a skip", '"rule":', '"rule":"go.b.1","rule":'],
		["in a skip, by an escape", '"rule":', '"\\u0072ule":"go.b.1","rule":'],
		["below what is read", '"source":"npm"', '"source":"npm","places":{"a":[{"b":1,"b":2}]}'],
	]) {
		const text = good.replace(from, () => to);
		assert.notEqual(text, good, name);
		assert.throws(() => pinOf(text, "f"), (e) => e instanceof Stop && / twice: /.test(e.message), name);
	}
	// A name again in another object, or as a value, is no second member.
	assert.equal(pinOf(withSkip([{ rule: "rule", reason: "r" }, { rule: "rule", reason: '{"rule":1,"rule":2}' }]), "f").skips.length, 2);
});

test("a pin that isn't in the form is refused", () => {
	const text = JSON.stringify(PIN);
	for (const [name, wrong] of [
		["empty", ""],
		["a list", "[]"],
		["null", "null"],
		["two values", text + text],
		["a byte order mark", "\ufeff" + text],
		["CRLF", text + "\r\n"],
		["too long", text + " ".repeat(1024 * 1024)],
		["the format 2", JSON.stringify({ ...PIN, format: 2 })],
		["the format as a word", JSON.stringify({ ...PIN, format: "1" })],
		["publishers at the top", JSON.stringify({ ...PIN, publishers: ["b.c"] })],
		["no tags", JSON.stringify({ ...PIN, tags: undefined })],
		["no rulebooks", JSON.stringify({ ...PIN, rulebooks: undefined })],
		["no rulebook", JSON.stringify({ ...PIN, rulebooks: [] })],
		["a rulebook twice", JSON.stringify({ ...PIN, rulebooks: [PIN.rulebooks[0], PIN.rulebooks[0]] })],
		["a rulebook that is no object", JSON.stringify({ ...PIN, rulebooks: [PIN.rulebooks[0], "book"] })],
		["an entry with no source", withEntry({ source: undefined })],
		["another member of the entry", withEntry({ level: "off" })],
		["__proto__ at the top", text.replace("{", '{"__proto__":{"skip":[]},')],
		["__proto__ in the entry", text.replace('"name"', '"__proto__":{},"name"')],
		["half of a character in a value", text.replace("npm", "\\ud800")],
		["half of a character in a name", text.replace('"source":"npm"', '"source":"npm","places":{"\\ud800":1}')],
		["nested too deep", text.replace('"npm"', `"npm","places":${"[".repeat(20000)}${"]".repeat(20000)}`)],
	]) refused(wrong, name);
	refused(withSkip([{ rule: "go.a.1" }]).replace('"rule"', '"__proto__":{},"rule"'), "__proto__ in a skip", "skip 1 of f ");
});

test("publishers are held to gragas's form", () => {
	const many = Array.from({ length: 65 }, (_, i) => `p${String(i).padStart(2, "0")}`);
	for (const publishers of [["a"], ["@a", "a", "b_c.d-e"], many.slice(1), ["a".repeat(64)], ["_a"]]) assert.deepEqual(pinOf(withEntry({ publishers }), "f").publishers, publishers);
	assert.deepEqual(pinOf(withEntry({ publishers: undefined, version: undefined }), "f").publishers, []);
	for (const [name, more] of [
		["beside no version", { version: undefined }],
		["a word", { publishers: "a" }],
		["none", { publishers: [] }],
		["65", { publishers: many }],
		["no text", { publishers: [1] }],
		["null", { publishers: null }],
		["twice", { publishers: ["a", "a"] }],
		["out of order", { publishers: ["b", "a"] }],
		...["", "@", "-a", ".a", "@-a", "A", "a b", "a/b", "a\n", "a".repeat(65)].map((one) => [JSON.stringify(one), { publishers: [one] }]),
	]) refused(withEntry(more), name, "f has an entry of rulebooks that ");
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

test("a place is a text, a list of texts or such lists by group, and nothing else", () => {
	for (const places of [{}, { a: "x" }, { a: ["x", "y"] }, { a: { core: ["x"], domain: ["y"] }, b: "z" }]) assert.equal(placesFault(places), "", JSON.stringify(places));
	for (const places of [null, [], "x", { a: 1 }, { a: null }, { a: "" }, { a: [] }, { a: [""] }, { a: ["x", 1] }, { a: {} }, { a: { core: "x" } }, { a: { core: [] } }, { a: { core: { x: ["y"] } } }, { a: Array(129).fill("x") }]) {
		assert.notEqual(placesFault(places), "", JSON.stringify(places));
	}
	assert.match(placesFault({ fine: "x", odd: 1 }), /a place odd /);
	assert.equal(placesFault(Object.fromEntries(Array.from({ length: 64 }, (_, i) => [`p${i}`, "x"]))), "");
	assert.notEqual(placesFault(Object.fromEntries(Array.from({ length: 65 }, (_, i) => [`p${i}`, "x"]))), "");
});

test("a base ref is the name of one revision", () => {
	for (const ref of ["main", "origin/main", "release/1.2", "a".repeat(255), "0".repeat(40), "a@b", "feature-x"]) assert.equal(refFault(ref), "", ref);
	const odd = ["", "a".repeat(256), "a b", "a\n", "a\u00e9", "a~1", "a^", "a:b", "a?", "a*", "a[b", "a\\b", "-a", "--all", "/a", ".a", "a..b", "a@{1}", "a//b", "a/.b", "a/", "a.", "a.lock"];
	for (const ref of odd) assert.notEqual(refFault(ref), "", JSON.stringify(ref));
});

test("a pin shows that no check ran beside it only where it is read whole and names no publishers", () => {
	const one = (more) => JSON.stringify({ format: 1, rulebooks: [{ name: "lark", source: "npm", version: "1.2.3", ...more }], tags: [] });
	for (const text of [one({}), "{}", '{"format":7,"other":{"a":[1]}}', '{"a":"publishers"}']) assert.equal(mayHaveRun(text), "", text);
	for (const text of [one({ publishers: ["acme"] }), one({ publishers: [] }), '{"publishers":null}', '{"a":[{"\\u0070ublishers":1}]}']) {
		assert.equal(mayHaveRun(text), "names a publisher of checks", text);
	}
	const unread = [null, "", "{", "[]", "1", "null", '{"a":{"publishers":["acme"]},"a":1}', `{"a":"${"x".repeat(2 ** 21)}"}`];
	for (const text of unread) assert.equal(mayHaveRun(text), "can't be read", String(text).slice(0, 60));
});

test("an answer may leave out its notes, and a note has its entry and a text", () => {
	const answer = (notes) => ({ findings: [], notJudged: [], ...notes });
	for (const notes of [{}, { notes: [] }, { notes: [{ entry: "a", message: "x" }] }]) assert.equal(wellFormed(answer(notes), "a"), true, JSON.stringify(notes));
	for (const notes of [null, {}, "x", ["x"], [null], [{ entry: "b", message: "x" }], [{ entry: "a" }], [{ entry: "a", message: "" }], [{ entry: "a", message: 1 }], [{ message: "x" }]]) {
		assert.equal(wellFormed(answer({ notes }), "a"), false, JSON.stringify(notes));
	}
	assert.equal(wellFormed({ notes: [{ entry: "a", message: "x" }] }, "a"), false);
});
