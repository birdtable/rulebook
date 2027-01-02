// What a checker's folder may import. The runner takes one folder, so nothing may lead out of it.
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { fileURLToPath, pathToFileURL } from "node:url";

const root = fileURLToPath(new URL(".", import.meta.url));
const checkers = readdirSync(root, { withFileTypes: true }).filter((e) => e.isDirectory()).map((e) => e.name).sort();

// The files that run as programs of their own and read a disk. The list only shrinks: a checker that moves to
// check(input) takes its check.mjs off it in that commit.
const PROGRAMS = ["coverage-floor/check.mjs", "licence-exceptions/cli.mjs", "package-pins/check.mjs", "tsconfig-overlay/check.mjs"];
// The program that runs the check(input) checkers. It takes these six modules and one file of its own folder, which
// takes none, each by this very statement, loads nothing, and starts two programs: git, and node on the file below.
const RUNNER = "rulebook-checks/runner.mjs";
const RUNNER_IMPORTS = [
	'import { spawnSync } from "node:child_process"',
	'import { createHash } from "node:crypto"',
	'import { accessSync, closeSync, constants, existsSync, fstatSync, lstatSync, mkdirSync, mkdtempSync, openSync, readSync, readdirSync, readlinkSync, realpathSync, rmSync, writeFileSync } from "node:fs"',
	'import { tmpdir } from "node:os"',
	'import { delimiter, dirname, extname, isAbsolute, join, relative, sep } from "node:path"',
	'import { fileURLToPath } from "node:url"',
	'import { Stop, inside, isGlob, madeFault, matches, mayHaveRun, pinOf, placesFault, refFault, termsOf, weighed, wellFormed } from "./rules.mjs"',
];
// The program that node is started on for each check. It takes these three modules and loads one file, a check
// that the runner has written to the private folder.
const ONE = "rulebook-checks/one.mjs";
const ONE_IMPORTS = [
	'import { readFileSync, writeSync } from "node:fs"',
	'import { dirname, join } from "node:path"',
	'import { fileURLToPath, pathToFileURL } from "node:url"',
];
const ONE_LOADS = "module = await import(at);";
const PROGRAM_MODULES = ["node:fs", "node:path", "node:url", "node:util"];
// The ESLint plugin, and what it is built with.
const PLUGIN_MODULES = ["eslint", "estree", "node:path"];
// One rule asks the disk one thing, whether a folder holds .git, to find the repository's root: this file alone may
// take this one name.
const PLUGIN_DISK = { file: "eslint-plugin/src/inline-directive/index.ts", statement: 'import { existsSync } from "node:fs"' };
// Types alone, which the build erases: `import type` loads nothing.
const PLUGIN_TYPES = /^\s*import\s+type\s+ts\s+from\s*["']typescript["']$/;
// The only things a check(input) checker takes from Node, each by the whole statement: one name, no `as`,
// no default or namespace import.
const TAKEN = [
	["createHash", "node:crypto"],
	["posix", "node:path"],
	["gzipSync", "node:zlib"],
].map(([name, module]) => new RegExp(`^\\s*import\\s*\\{\\s*${name}\\s*\\}\\s*from\\s*["']${module}["']$`));
// These two fall back to the folder the process was started in, so the answer would hang on the machine.
const STARTED_IN = /\bposix\s*\.\s*(?:resolve|relative)\b/g;

// What reaches the machine with no import, each in the form of a use, so the bare word in a text passes.
// This test guards our own checks against a slip; it is no wall.
const UNIMPORTED = /(?<![\w$.])(?:process\s*(?:\?\.|\.(?=[A-Za-z_$])|\[)|globalThis\s*(?:\?\.|\.|\[)|(?:fetch|eval|Function)\s*\()/g;

const SOURCE = /\.[cm]?[jt]sx?$/;
const NOT_SHIPPED = /(^|\/)(node_modules|dist|test|tests|fixtures|testdata)\/|\.test\./;
const COMMENTS = /^\s*\/\*[\s\S]*?\*\/|^\s*\/\/.*$/gm;
const IMPORT = /(?:^|;)\s*import\s*(?:[\w$*{},\s]+?\bfrom\s*)?(["'])([^"'\n]*)\1/gm;
const EXPORT_FROM = /(?:^|;)\s*export\s*(?:type\s*)?(?:\*(?:\s*as\s+[\w$]+)?|\{[^}]*\})\s*from\s*(["'])([^"'\n]*)\1/gm;
// An import() or require() call, with its argument where that is plain text.
const CALL = /\b(?:import|require)\s*\(\s*(?:(["'])([^"'\n\\]*)\1\s*[,)])?/g;

const sources = (name) =>
	readdirSync(join(root, name), { recursive: true })
		.map((path) => path.replaceAll("\\", "/"))
		.filter((path) => SOURCE.test(path) && !NOT_SHIPPED.test(path));

// A checker's files that are no program.
const checked = (name) => sources(name).filter((path) => ![...PROGRAMS, RUNNER, ONE].includes(`${name}/${path}`));

function imports(text) {
	const code = text.replace(COMMENTS, "");
	return [IMPORT, EXPORT_FROM, CALL].flatMap((form) => [...code.matchAll(form)].map((m) => ({ statement: m[0].replace(/^;/, ""), spec: m[2] })));
}

function refused(name, path, { statement, spec }) {
	// Held whole by a test of its own.
	if ([RUNNER, ONE].includes(`${name}/${path}`)) return undefined;
	if (spec === undefined) return "an argument that is not plain text";
	if (/^\.\.?(\/|$)/.test(spec)) {
		const folder = pathToFileURL(join(root, name, "/")).href;
		const target = new URL(spec, pathToFileURL(join(root, name, path))).href;
		if (!target.startsWith(folder)) return `${spec}, which leaves the folder`;
		if (!PROGRAMS.includes(`${name}/${path}`) && PROGRAMS.includes(`${name}/${target.slice(folder.length)}`)) return `${spec}, which is a program`;
		return NOT_SHIPPED.test(target.slice(folder.length)) ? `${spec}, which is not read here` : undefined;
	}
	if (PROGRAMS.includes(`${name}/${path}`) && PROGRAM_MODULES.includes(spec)) return undefined;
	if (name === "eslint-plugin" && PLUGIN_MODULES.includes(spec)) return undefined;
	if (name === "eslint-plugin" && PLUGIN_TYPES.test(statement)) return undefined;
	if (`${name}/${path}` === PLUGIN_DISK.file && statement.trim() === PLUGIN_DISK.statement) return undefined;
	if (TAKEN.some((form) => form.test(statement))) return undefined;
	return spec;
}

test("no file of a checker imports what its folder does not hold", () => {
	const bad = checkers.flatMap((name) =>
		sources(name).flatMap((path) =>
			imports(readFileSync(join(root, name, path), "utf8")).flatMap((one) => {
				const why = refused(name, path, one);
				return why === undefined ? [] : [`${name}/${path} imports ${why}`];
			}),
		),
	);
	assert.deepEqual(bad, []);
});

test("the one disk import of the plugin is one name in one file", () => {
	const said = (path, text) => imports(text).map((one) => refused("eslint-plugin", path, one));
	const own = "src/inline-directive/index.ts";
	assert.deepEqual(said(own, PLUGIN_DISK.statement), [undefined]);
	assert.deepEqual(said(own, 'import { readFileSync } from "node:fs"'), ["node:fs"]);
	assert.deepEqual(said("src/another-rule/index.ts", PLUGIN_DISK.statement), ["node:fs"]);
});

// A file's import and export-from statements, and how many import() and require() calls it holds.
function held(file) {
	const code = readFileSync(join(root, file), "utf8").replace(COMMENTS, "");
	const statements = [IMPORT, EXPORT_FROM].flatMap((form) => [...code.matchAll(form)].map((m) => m[0].replace(/^;/, "").trim()));
	return { code, statements, calls: [...code.matchAll(CALL)].length };
}

test("the runner takes six modules and one file that takes none, loads nothing and starts two programs", () => {
	const { code, statements, calls } = held(RUNNER);
	assert.deepEqual(statements, RUNNER_IMPORTS);
	assert.equal(calls, 0);
	assert.equal([...code.matchAll(/spawnSync\(/g)].length, 2);
	const rules = held("rulebook-checks/rules.mjs");
	assert.deepEqual([rules.statements, rules.calls], [[], 0]);
});

test("the program a check runs in takes three modules and loads one file", () => {
	const { code, statements, calls } = held(ONE);
	assert.deepEqual(statements, ONE_IMPORTS);
	assert.equal(calls, 1);
	assert.equal(code.split(ONE_LOADS).length, 2);
});

test("no checker's answer hangs on the folder it was started in", () => {
	const bad = checkers
		.filter((name) => name !== "eslint-plugin")
		.flatMap((name) =>
			checked(name).flatMap((path) =>
				[...readFileSync(join(root, name, path), "utf8").replace(COMMENTS, "").matchAll(STARTED_IN)].map((m) => `${name}/${path} calls ${m[0]}`),
			),
		);
	assert.deepEqual(bad, []);
});

test("no checker reaches the machine without an import", () => {
	const bad = checkers
		.filter((name) => name !== "eslint-plugin")
		.flatMap((name) =>
			checked(name).flatMap((path) =>
				[...readFileSync(join(root, name, path), "utf8").replace(COMMENTS, "").matchAll(UNIMPORTED)].map((m) => `${name}/${path} uses ${m[0]}`),
			),
		);
	assert.deepEqual(bad, []);
});

test("a checker listed as a program still is one", () => {
	const stale = PROGRAMS.filter((file) => {
		const [name, path] = file.split("/");
		return !checkers.includes(name) || !sources(name).includes(path) || !imports(readFileSync(join(root, file), "utf8")).some((one) => PROGRAM_MODULES.includes(one.spec));
	});
	assert.deepEqual(stale, []);
});

test("every copy of read.mjs is the same file", () => {
	const copies = checkers.filter((name) => readdirSync(join(root, name)).includes("read.mjs"));
	assert.deepEqual(copies, ["baselines", "change-records", "dependency-records", "gate-records", "web-budget"]);
	const [first, ...others] = copies.map((name) => readFileSync(join(root, name, "read.mjs"), "utf8"));
	for (const other of others) assert.equal(other, first);
});

test("every copy of go-mod.mjs is the same file", () => {
	const copies = checkers.filter((name) => readdirSync(join(root, name)).includes("go-mod.mjs"));
	assert.deepEqual(copies, ["change-records", "gate-records", "layers", "structure"]);
	const [first, ...others] = copies.map((name) => readFileSync(join(root, name, "go-mod.mjs"), "utf8"));
	for (const other of others) assert.equal(other, first);
});

test("every copy of input.mjs is the same file", () => {
	const copies = checkers.filter((name) => readdirSync(join(root, name)).includes("input.mjs"));
	assert.deepEqual(copies, ["baselines", "built-web", "change-records", "command-tree", "contracts", "copied-files", "dependency-records", "design-values", "docs", "env-files", "fuzz-targets", "gate-records", "gate-steps", "infra-plan", "layers", "licence-exceptions", "lint-reports", "measure-records", "name-lists", "project-config", "sql-files", "structure", "stylesheets", "unit-files", "web-budget", "web-source"]);
	const [first, ...others] = copies.map((name) => readFileSync(join(root, name, "input.mjs"), "utf8"));
	for (const other of others) assert.equal(other, first);
});

test("every copy of places.mjs is the same file", () => {
	const copies = checkers.filter((name) => readdirSync(join(root, name)).includes("places.mjs"));
	assert.deepEqual(copies, ["sql-files", "unit-files"]);
	const [first, ...others] = copies.map((name) => readFileSync(join(root, name, "places.mjs"), "utf8"));
	for (const other of others) assert.equal(other, first);
});

test("every test file under checkers/ has its line in checkers-node.sh", () => {
	const files = readdirSync(root, { recursive: true })
		.filter((file) => file.endsWith(".test.mjs") && !file.split("/").includes("node_modules"))
		.sort();
	assert.ok(files.includes("imports.test.mjs"));
	const script = readFileSync(join(root, "../.github/ci/checkers-node.sh"), "utf8");
	// The script names a file from the repository's root, or from checkers/eslint-plugin after it moves there.
	const run = [...script.matchAll(/^(?:PATH="[^"]*" )?node --test (?:checkers|\.\.)\/(\S+)$/gm)].map((line) => line[1]);
	assert.deepEqual(files.filter((file) => !run.includes(file)), []);
});
