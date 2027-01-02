// The rulebook's checks over what the project's CI had ESLint write earlier in the job:
// its JSON report and the printed config of a named file.
// check(input) reads nothing but input: an entry's `made` holds those files, `files` the tracked ones.
import { fatal } from "./fatal.mjs";
import { NotJudged, openInput, renamed } from "./input.mjs";

const DEFAULTS = { testRules: ["max-lines-per-function", "@typescript-eslint/no-non-null-assertion"] };

const own = (o, k) => Object.prototype.hasOwnProperty.call(o, k);

function glob(pattern) {
	const body = pattern
		.split(/(\*\*\/|\*\*|\*)/)
		.map((p) => (p === "**/" ? "(?:.*/)?" : p === "**" ? ".*" : p === "*" ? "[^/]*" : p.replace(/[.+?^${}()|[\]\\]/g, "\\$&")))
		.join("");
	return new RegExp(`^${body}$`);
}

// A file CI made, by the check's own name for it, read as JSON.
function made(x, name) {
	const { path, text } = (own(x.made, name) && x.made[name]) || {};
	if (typeof text !== "string") throw new NotJudged(`${name} was not made in this run`);
	try {
		return { path, value: JSON.parse(text) };
	} catch {
		throw new NotJudged(`${path} is not JSON`);
	}
}

const list = (x, place) => {
	const value = [x.set[place] ?? []].flat();
	if (value.length === 0) throw new NotJudged(`nothing is named for ${place}`);
	return value;
};

// The report names files by their path on the runner: the tracked files tell where the project stands.
function report(x) {
	const { path, value } = made(x, "report");
	if (!Array.isArray(value) || value.length === 0) throw new NotJudged(`${path} reports no file`);
	let root;
	const rows = value.map((row) => {
		const parts = row.filePath.replaceAll("\\", "/").split("/");
		const at = parts.findIndex((_, i) => own(x.files, parts.slice(i).join("/")));
		// A built file may bear a tracked file's name: the shortest root is the project's.
		const under = at >= 0 ? parts.slice(0, at).join("/") : undefined;
		if (under !== undefined && (root === undefined || under.length < root.length)) root = under;
		if (!Array.isArray(row.messages)) throw new NotJudged(`${path}: ${row.filePath} has no list of messages`);
		return { full: parts.join("/"), messages: row.messages };
	});
	if (root === undefined) throw new NotJudged(`${path} names no file of the project`);
	const under = root === "" ? "" : `${root}/`;
	return { path, rows: rows.filter((r) => r.full.startsWith(under)).map((r) => ({ ...r, file: r.full.slice(under.length) })) };
}

function printed(x) {
	const { path, value } = made(x, "printed");
	if (typeof value?.rules !== "object" || value.rules === null) throw new NotJudged(`${path} is not a printed config`);
	return { path, config: value };
}

function typed(x) {
	const { path, config } = printed(x);
	const parser = config.languageOptions?.parserOptions ?? config.parserOptions ?? {};
	for (const key of ["project", "projectService"]) {
		if (parser[key]) x.at(path, 1, `the test file is linted with type information (parserOptions.${key})`);
	}
}

function testRules(x) {
	const { path, config } = printed(x);
	for (const name of list(x, "testRules")) {
		if (!own(config.rules, name)) continue;
		const severity = [config.rules[name]].flat()[0];
		if (severity !== 0 && severity !== "off") x.at(path, 1, `${name} is on for the test file`);
	}
}

// The severity each rule of the printed config has: 0, 1 or 2.
function severities(config, path) {
	return Object.entries(config.rules).map(([rule, value]) => {
		const set = [value].flat()[0];
		const severity = { off: 0, warn: 1, error: 2 }[set] ?? set;
		if (![0, 1, 2].includes(severity)) throw new NotJudged(`${path}: ${rule} has no severity`);
		return [rule, severity];
	});
}

function warns(x) {
	const { path, config } = printed(x);
	for (const [rule, severity] of severities(config, path)) {
		if (severity === 1) x.at(path, 1, `${rule} is at warn: make it error or off`);
	}
}

// The list a project keeps of the rules it planted a violation of, each with the file that holds it.
function planted(x) {
	const { path, config } = printed(x);
	const on = severities(config, path).filter(([, severity]) => severity > 0);
	if (!on.length) throw new NotJudged(`${path} has no rule on`);
	const [file] = list(x, "plants");
	let plants;
	try {
		plants = JSON.parse(x.files[file]).plants;
	} catch {
		plants = undefined;
	}
	if (!Array.isArray(plants)) throw new NotJudged(`${file} holds no list \`plants\``);
	for (const [rule] of on) {
		const rows = plants.filter((row) => row?.rule === rule);
		if (!rows.length) x.at(file, 1, `${rule} is on and has no plant: add a file it fires on, and list it`);
		else if (!rows.some((row) => own(x.files, row.plant))) x.at(file, 1, `${rule}: its plant is not a tracked file`);
	}
}

// The tracked files a place names, each with its row of the report.
function rootConfigs(x) {
	const patterns = list(x, "configs").map(glob);
	const named = Object.keys(x.files).filter((p) => patterns.some((r) => r.test(p))).sort();
	if (named.length === 0) throw new NotJudged("there is no root config file");
	const why = renamed(x.had, "configs", x.set.configs);
	if (why) x.skip(why);
	for (const gone of Object.keys(x.before ?? {}).sort()) {
		if (!own(x.files, gone) && patterns.some((r) => r.test(gone))) x.skip(`${gone} is a root config at the merge base and is gone or renamed`);
	}
	const { rows } = report(x);
	return named.map((file) => [file, rows.find((r) => r.file === file)]);
}

function parse(x) {
	const unlinted = [];
	for (const [file, row] of rootConfigs(x)) {
		if (!row || row.messages.some((m) => !m.fatal && /^File ignored\b/.test(m.message))) unlinted.push(file);
		for (const m of row?.messages ?? []) if (m.fatal) x.at(file, m.line ?? 1, `the file does not parse: ${m.message}`);
	}
	if (unlinted.length) throw new NotJudged(`the linter did not lint ${unlinted.join(", ")}`);
}

function ignored(x) {
	for (const [file, row] of rootConfigs(x)) {
		if (!row) x.at(file, 1, "the linter did not lint the file");
		else if (row.messages.some((m) => !m.fatal && /^File ignored\b/.test(m.message))) x.at(file, 1, "the linter ignores the file");
	}
}

function outputs(x) {
	const folders = list(x, "outputs").map((folder) => glob(`${folder.replace(/\/$/, "")}/**`));
	for (const { file, messages } of report(x).rows) {
		if (messages.some((m) => /^File ignored\b/.test(m.message))) continue;
		if (folders.some((r) => r.test(file))) x.at(file, 1, "a file of an output folder is linted");
	}
}

export const ENTRIES = {
	"ts-lint-config-5-typed": typed,
	"ts-lint-config-5-rules": testRules,
	"ts-lint-config-7-parse": parse,
	"ts-lint-config-7-ignored": ignored,
	"ts-lint-config-8": outputs,
	"lint-warn": warns,
	"lint-plants": planted,
	"lint-fatal": (x) => fatal(x, report(x)),
};

export function check(input) {
	input = openInput(input);
	const findings = [];
	const notJudged = [];
	for (const { entry, options, places, basePlaces, made } of input.entries) {
		const run = ENTRIES[entry];
		if (!run) {
			notJudged.push({ entry, reason: "this checker has no such entry" });
			continue;
		}
		try {
			run({
				set: { ...DEFAULTS, ...options, ...places },
				files: input.files ?? {},
				before: input.before,
				had: basePlaces,
				skip: (reason) => notJudged.push({ entry, reason }),
				made: made ?? {},
				at: (path, line, message) => findings.push({ entry, path, line, message }),
			});
		} catch (e) {
			// A file of another shape than the entry reads costs that entry only.
			notJudged.push({ entry, reason: e instanceof NotJudged ? e.message : `the entry could not read a file: ${e.message}` });
		}
	}
	return { findings, notJudged };
}
