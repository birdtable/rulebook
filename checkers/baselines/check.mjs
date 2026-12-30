// The rulebook's checks over a project's registered baselines and the files they suppress.
// check(input) reads nothing but input.
import { fresh, NotJudged, own, run } from "./read.mjs";

const isMap = (value) => value !== null && typeof value === "object" && !Array.isArray(value);

// The records of the register that name a tool file.
function records(x, files) {
	const path = x.set.register;
	const { format, baselines } = x.json(path, files) ?? {};
	if (format !== 1 || !Array.isArray(baselines)) throw new NotJudged(`${path} is not a baselines register of format 1`);
	return baselines.filter((record) => typeof record.tool_file === "string");
}

// A tool file in the form of ESLint's bulk suppressions: each file's count over its rules.
function counts(x, path, files) {
	const data = x.json(path, files);
	const sum = (rules) => {
		if (!isMap(rules)) throw new NotJudged(`${path} is not a suppressions file`);
		return Object.values(rules).reduce((total, rule) => {
			if (!Number.isInteger(rule?.count) || rule.count < 0) throw new NotJudged(`${path} is not a suppressions file`);
			return total + rule.count;
		}, 0);
	};
	if (!isMap(data)) throw new NotJudged(`${path} is not a suppressions file`);
	return new Map(Object.entries(data).map(([file, rules]) => [file, sum(rules)]));
}

// Each registered tool file that is there. None, or none with a key where keys are what is judged, is
// an empty input.
function toolFiles(x, { keys = true } = {}) {
	const found = [];
	for (const record of records(x)) {
		if (record.tool !== "eslint") {
			x.skip(`${record.tool_file} is of the tool ${record.tool}, whose form is not read`);
		} else if (own(x.files, record.tool_file)) {
			found.push([record.tool_file, counts(x, record.tool_file), record]);
		} else {
			x.skip(`${record.tool_file} is named in the register and is not in the tree`);
		}
	}
	x.some(found, "the register, of suppressions files,");
	if (keys) x.some(found.flatMap(([, now]) => [...now.keys()]), "every registered suppressions file");
	return found;
}

// Where a record's counts stood at the base: its own file, or, where the base lacks that one, the file the
// same record named there. So a tool file under a new name does not start its counts anew.
function earlier(x, before, path, record) {
	if (own(before, path)) return path;
	if (!own(before, x.set.register)) {
		const why = x.compare("register");
		if (why) throw new NotJudged(why);
		return undefined;
	}
	const named = records(x, before).filter((r) => r.tool === "eslint" && own(before, r.tool_file));
	const by = (key) => (typeof record[key] === "string" && record[key] !== "" ? named.find((r) => r[key] === record[key]) : undefined);
	const same = by("id") ?? by("rule");
	if (![record.id, record.rule].some((value) => typeof value === "string" && value !== "")) {
		x.skip(`${path}: its record has no id and no rule, so its counts at the base can't be found`);
	}
	return same?.tool_file;
}

// A tool file the base's register named, still in the tree and named by no record now, is judged by nothing.
function dropped(x, before) {
	const why = x.compare("register");
	if (why) return x.skip(why);
	if (!own(before, x.set.register)) return;
	const named = new Set(records(x).map((r) => r.tool_file));
	for (const r of records(x, before)) {
		if (r.tool === "eslint" && own(x.files, r.tool_file) && !named.has(r.tool_file)) x.skip(`${r.tool_file}: the register no longer names it`);
	}
}

// The files of the base that are gone, each with the new file that has its text.
function renames(x, before) {
	const gone = Object.keys(before).filter((path) => !own(x.files, path) && !x.baseSubmodules().includes(path)).sort();
	const moved = new Map();
	for (const path of Object.keys(x.files).sort()) {
		if (own(before, path) || x.submodules.includes(path)) continue;
		const at = gone.findIndex((old) => x.baseDigest(old) === x.digest(path));
		if (at >= 0) moved.set(path, gone.splice(at, 1)[0]);
	}
	return moved;
}

const at = (x, path, key, message) => x.at(path, x.line(path, key), message);

const lines = (text) => text.split("\n").length - (text.endsWith("\n") ? 1 : 0);

const DEFAULTS = { max: 1000, excluded: [] };

const CODE = /\.(go|py|astro|liquid|ts|tsx|mts|cts|js|jsx|mjs|cjs)$/;

function glob(pattern) {
	const body = pattern
		.split(/(\*\*\/|\*\*|\*)/)
		.map((p) => (p === "**/" ? "(?:.*/)?" : p === "**" ? ".*" : p === "*" ? "[^/]*" : p.replace(/[.+?^${}()|[\]\\]/g, "\\$&")))
		.join("");
	return new RegExp(`^${body}$`);
}

// A limit raised, or a code file excluded that the settings at the merge base counted, is not judged.
function loosened(x, excluded) {
	if (x.had === null || x.was === null) throw new NotJudged("the settings at the merge base can't be read");
	if (x.had === undefined && x.was === undefined) return;
	const old = { max: DEFAULTS.max, excluded: DEFAULTS.excluded, ...x.was, ...x.had };
	if (x.set.max > old.max) x.skip(`max rose from ${old.max} to ${x.set.max} since the merge base`);
	const before = [old.excluded].flat().map(glob);
	for (const path of Object.keys(x.files).sort()) {
		if (CODE.test(path) && excluded.some((e) => e.test(path)) && !before.some((e) => e.test(path))) {
			x.skip(`${path} is excluded now and not by the settings at the merge base`);
		}
	}
}

export const ENTRIES = {
	"ceiling-raise": (x) => {
		const before = x.base();
		const { author, verdicts: place } = x.set;
		if (typeof author !== "string" || author === "") throw new NotJudged("author is not a name");
		const why = x.compare("verdicts");
		if (why) throw new NotJudged(why);
		const stored = (files) => x.rows(place, "verdicts", files);
		// Only a verdict the base lacks lets this change raise a count.
		const verdicts = fresh(
			own(x.files, place) ? stored() : [],
			own(before, place) ? stored(before) : [],
			(v) => [v.baseline, v.key, v.to, v.by],
		);
		const moved = renames(x, before);
		dropped(x, before);
		for (const [path, now, record] of toolFiles(x)) {
			// A baseline that is new has no ceiling to rise from.
			const was_at = earlier(x, before, path, record);
			if (was_at === undefined) continue;
			const old = counts(x, was_at, before);
			for (const [file, count] of now) {
				// A moved entry is baseline-rename's.
				if (!old.has(file) && old.has(moved.get(file))) continue;
				const was = old.get(file) ?? 0;
				if (count <= was) continue;
				const passed = verdicts.some(
					(v) => v.baseline === path && v.key === file && v.to === count && typeof v.by === "string" && v.by !== "" && v.by !== author,
				);
				if (!passed) at(x, path, file, `${file}: count rose from ${was} to ${count} with no second-party verdict`);
			}
		}
	},
	"baseline-missing-file": (x) => {
		for (const [path, now] of toolFiles(x)) {
			for (const file of now.keys()) {
				if (!own(x.files, file)) at(x, path, file, `${file}: no such file: remove the entry, or move it to the file's new path`);
			}
		}
	},
	"baseline-rename": (x) => {
		const before = x.base();
		const moved = renames(x, before);
		dropped(x, before);
		for (const [path, now, record] of toolFiles(x)) {
			const was_at = earlier(x, before, path, record);
			if (was_at === undefined) continue;
			const old = counts(x, was_at, before);
			for (const [file, count] of now) {
				const from = moved.get(file);
				if (old.has(from) && count > old.get(from)) at(x, path, file, `${file}: moved from ${from}: the number ${old.get(from)} may not rise to ${count}`);
			}
		}
	},
	"empty-baseline": (x) => {
		for (const [path, now] of toolFiles(x, { keys: false })) {
			if ([...now.values()].every((count) => count === 0)) {
				x.at(path, 1, `${path}: at zero: delete the file and the record's tool_file, and make the rule an error`);
			}
		}
	},
	"suppressed-file-lines": (x) => {
		const before = x.base();
		const moved = renames(x, before);
		const path = x.set.suppressions;
		const why = x.compare("suppressions");
		if (why) throw new NotJudged(why);
		const listed = x.json(path);
		if (!isMap(listed)) throw new NotJudged(`${path} is not a suppressions file`);
		for (const file of x.some(Object.keys(listed), path).sort()) {
			if (!own(x.files, file)) continue;
			const from = own(before, file) ? file : moved.get(file);
			if (from === undefined) continue;
			const now = lines(x.files[file]);
			const was = lines(before[from]);
			if (now > was) x.at(file, was + 1, `${file}: ${now} lines, ${was} before: a suppressed file does not grow`);
		}
	},
	"escape-suppressions-shrink": (x) => {
		const before = x.base();
		const { suppressions: path, escapes } = x.set;
		if (!Array.isArray(escapes) || !escapes.length) throw new NotJudged("escapes names no rule");
		const total = (files) => {
			const data = x.json(path, files);
			if (!isMap(data) || !Object.values(data).every(isMap)) throw new NotJudged(`${path} is not a suppressions file`);
			return Object.values(data)
				.flatMap((rules) => escapes.filter((rule) => own(rules, rule)).map((rule) => rules[rule]?.count))
				.reduce((sum, count) => {
					if (!Number.isInteger(count) || count < 0) throw new NotJudged(`${path} is not a suppressions file`);
					return sum + count;
				}, 0);
		};
		const now = total(x.files);
		if (x.was === null) x.skip("the settings at the merge base can't be read");
		else if (x.had !== undefined || x.was !== undefined) {
			for (const rule of [x.was?.escapes ?? ESCAPES].flat()) if (!escapes.includes(rule)) x.skip(`escapes names ${rule} no more`);
		}
		const why = x.compare("suppressions");
		if (why) throw new NotJudged(why);
		// A first suppressions file is the adoption of the baseline, not growth.
		if (!own(before, path)) return;
		const was = total(before);
		if (now > was) x.at(path, 1, `${now} suppressed type escapes, ${was} at the merge base: the count only falls`);
	},
	"oversize-count": (x) => {
		const before = x.base();
		const { max } = x.set;
		if (!Number.isInteger(max) || max < 1) throw new NotJudged("max is not a number of lines");
		const excluded = x.set.excluded.map(glob);
		const code = (files) => Object.keys(files).filter((path) => CODE.test(path) && !excluded.some((e) => e.test(path))).sort();
		loosened(x, excluded);
		const over = (files, paths) => paths.filter((path) => lines(files[path]) > max);
		const now = over(x.files, x.some(code(x.files), "the tree's code"));
		const was = over(before, code(before));
		if (now.length <= was.length) return;
		const moved = renames(x, before);
		for (const file of now) {
			if (was.includes(file) || was.includes(moved.get(file))) continue;
			x.at(file, max + 1, `${file}: over ${max} lines: ${now.length} such files, ${was.length} at the merge base`);
		}
	},
};

// The rules whose suppression is a value that escapes the type system.
const ESCAPES = [
	"ban-ts-comment",
	"consistent-type-assertions",
	"no-explicit-any",
	"no-non-null-assertion",
	"no-unsafe-type-assertion",
].map((name) => `@typescript-eslint/${name}`);

export const check = (input) => run(ENTRIES, input, { ...DEFAULTS, escapes: ESCAPES });
