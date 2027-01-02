// The rulebook's checks of copied and generated files.
// check(input) reads nothing but input: the runner reads the files and fills `before`.
import { createHash } from "node:crypto";
import { blobs, NotJudged, openInput, scanned, unlike } from "./input.mjs";

// Rule data an option may replace. Where files lie is never a default: it is a place.
const DEFAULTS = {
	questions: ["kind", "module", "name", "runtime", "shared"],
	schemaLibraries: ["@effect/schema", "@sinclair/typebox", "ajv", "arktype", "io-ts", "joi", "superstruct", "typebox", "valibot", "yup", "zod"],
	skipped: ["testdata", "vendor"],
};

const own = (o, k) => Object.prototype.hasOwnProperty.call(o, k);
const sha256 = (text) => createHash("sha256").update(text).digest("hex");

function read(files, path) {
	if (!own(files, path)) throw new NotJudged(`${path} is not there`);
	return files[path];
}

function json(files, path) {
	const text = read(files, path);
	try {
		return JSON.parse(text);
	} catch {
		throw new NotJudged(`${path} is not JSON`);
	}
}

// Nothing to judge is not a pass.
function some(list, what) {
	if (!list.length) throw new NotJudged(`${what} holds nothing to judge`);
	return list;
}

function lineOf(text, needle) {
	const at = text.indexOf(needle);
	return at < 0 ? 1 : text.slice(0, at).split("\n").length;
}

const lines = (text) => text.split("\n").map((l) => l.trim()).filter((l) => l && !l.startsWith("#"));
const head = (text) => text.split("\n").slice(0, 5);
const basename = (path) => path.slice(path.lastIndexOf("/") + 1);
const isDate = (value) => /^\d{4}-\d{2}-\d{2}$/.test(value) && !Number.isNaN(Date.parse(value)) && new Date(value).toISOString().startsWith(value);

function glob(pattern) {
	const body = pattern
		.split(/(\*\*\/|\*\*|\*)/)
		.map((p) => (p === "**/" ? "(?:.*/)?" : p === "**" ? ".*" : p === "*" ? "[^/]*" : p.replace(/[.+?^${}()|[\]\\]/g, "\\$&")))
		.join("");
	return new RegExp(`^${body}$`);
}

function context(input, options, places, found, entry, skipped, had, notes, made, wasOptions) {
	// A place the program has not filled leaves the entry unjudged.
	const set = new Proxy({ ...DEFAULTS, ...options, ...places }, {
		get(all, key) {
			if (all[key] === undefined) throw new NotJudged(`the place ${String(key)} is not filled`);
			if (Array.isArray(DEFAULTS[key]) && !Array.isArray(all[key])) throw new NotJudged(`the option ${String(key)} is not a list`);
			return all[key];
		},
	});
	return {
		set,
		skip: (reason) => skipped.push({ entry, reason }),
		files: input.files,
		before: input.before,
		made: made ?? {},
		had,
		wasOptions,
		// Why the file of the place `key` can't be compared with the base's, or nothing where it can.
		compare: (key, path = set[key]) => {
			const { why, note } = unlike(input.files, input.before, had, key, set[key], path);
			if (note && !notes.some((n) => n.entry === entry && n.message === note)) notes.push({ entry, message: note });
			return why;
		},
		digest: (path) => input.digest(path),
		scanned: () => scanned(input),
		blobs: () => blobs(input),
		report(path, line, message) {
			found.push({ entry, path, line, message });
		},
		at(path, needle, message) {
			const line = needle && own(input.files, path) ? lineOf(input.files[path], needle) : 1;
			found.push({ entry, path, line, message });
		},
	};
}

// The files a manifest of path and hash names, against their bytes.
function hashed(x, list, message) {
	for (const [path, hash] of some(Object.entries(list), "the list of hashes")) {
		if (!own(x.files, path) || x.digest(path) !== hash) x.at(path, "", message(path));
	}
}

function copies(x) {
	const list = json(x.files, x.set.copies);
	if (!Array.isArray(list)) throw new NotJudged(`${x.set.copies} is not a list`);
	return list;
}

// The generated file at the place is there and some command of `generators` makes it.
function listed(x, place, what) {
	const path = x.set[place];
	const made = Object.values(json(x.files, x.set.generators)).flat();
	if (!own(x.files, path) || !made.some((g) => glob(g).test(path))) x.at(x.set.generators, "", `the ${what} ${path} is missing or no generator lists it`);
}

function banner(x, place) {
	const path = x.set[place];
	if (!head(read(x.files, path)).some((l) => /generated.*do not edit/i.test(l))) x.at(path, "", `${path} has no banner saying it is generated and not to be edited`);
}

function compares(line, command) {
	// A compare whose failure is thrown away compares nothing.
	if (/\|\|\s*(true\b|:(?=[\s;&|)]|$)|exit\s+0\b|echo\b(?!.*\bexit\s+[1-9]))/.test(line)) return false;
	if (/;\s*true\s*($|[;#"'])/.test(line)) return false;
	if (/\bgit diff\b.*--(exit-code|quiet)\b/.test(line)) return true;
	if (/\bgit status --porcelain\b/.test(line) && /\btest -z\b|\[ -[zn]\b|\bgrep\b|\bexit 1\b/.test(line)) return true;
	return line.includes(command) && /\s--check\b/.test(line);
}

function runs(line, command) {
	const at = line.indexOf(command);
	return at >= 0 && /^($|[\s;&|)"'])/.test(line.slice(at + command.length));
}

// Every other file named as the token file is named is a copy: the manifest holds its hash, and the bytes match it.
function tokenCopies(x) {
	const designFile = x.set.tokens;
	read(x.files, designFile);
	const record = json(x.files, x.set.manifest);
	const name = basename(designFile);
	const copied = Object.keys(x.files).filter((p) => p !== designFile && basename(p) === name && !p.split("/").some((part) => part === "testdata"));
	for (const path of some([...new Set([...copied, ...Object.keys(record).filter((p) => basename(p) === name)])], "the list of token copies")) {
		if (!own(record, path)) x.at(path, "", `supply.provenance.8: ${path} is a copy of the token file that ${x.set.manifest} does not record`);
		else if (!own(x.files, path) || x.digest(path) !== record[path]) x.at(path, "", `supply.provenance.8: ${path} is not equal to what ${x.set.manifest} records for it`);
	}
}

// The first line at which the tracked page and the rendered one part, and how many lines do.
function parts(page, rendered) {
	const a = page.split("\n");
	const b = rendered.split("\n");
	const differ = Array.from({ length: Math.max(a.length, b.length) }, (_, i) => i).filter((i) => a[i] !== b[i]);
	return differ.length ? { line: Math.min(differ[0] + 1, a.length), many: differ.length } : undefined;
}

// A page is what its data makes. CI renders each listed page and hands it over as the made file of the page's path.
function numberPages(x) {
	const list = x.set.numberPages;
	const rows = json(x.files, list);
	if (!Array.isArray(rows)) throw new NotJudged(`${list} is not a list`);
	for (const row of some(rows, list)) {
		const { page, data, command } = row ?? {};
		if (typeof page !== "string" || page === "") {
			x.skip(`${list}: a row names no page`);
			continue;
		}
		const sources = [data].flat().filter((d) => typeof d === "string" && d !== "");
		if (!sources.length || typeof command !== "string" || command.trim() === "") {
			x.at(list, page, `${page} is listed with no ${sources.length ? "command" : "data"}`);
		}
		for (const source of sources) {
			if (!own(x.files, source)) x.at(list, source, `${page}: its data file ${source} is not tracked`);
		}
		const rendered = own(x.made, page) ? x.made[page] : undefined;
		if (typeof rendered?.text !== "string") x.skip(`${page} was not rendered in this run`);
		else if (rendered.path === page) x.skip(`${page} was rendered over the tracked page, so there is nothing to compare`);
		else if (!own(x.files, page)) x.at(list, page, `${page} is listed and not tracked`);
		else {
			const off = parts(x.files[page], rendered.text);
			if (off) {
				const message = `${page} is not what its data makes: ${off.many} line(s) differ from the rendered page, the first here`;
				x.report(page, off.line, message);
			}
		}
	}
}

// What names a row of a list, so that a row put before it or taken out does not move its numbers. A row with none
// is known by its position alone, which says nothing of which row it was.
const nameOf = (row) => [row?.id, row?.name, row?.key, row?.path].find((v, i) => typeof v === "string" || (i === 0 && Number.isFinite(v)));

// Every value at or under one of `keys`, by where it lies: [key, value] under the path to it.
function frozen(value, keys, path, under = undefined, out = new Map(), loose = false) {
	if (value === null || typeof value !== "object") {
		if (under !== undefined) {
			const at = JSON.stringify(path);
			if (out.has(at)) throw new NotJudged(`two rows are named alike at ${path.join(" > ")}`);
			out.set(at, { key: under, value, name: path.join(" > "), leaf: path.at(-1), loose });
		}
		return out;
	}
	for (const [k, v] of Object.entries(value)) {
		const named = Array.isArray(value) ? nameOf(v) : k;
		const step = named === undefined ? `[${k}]` : String(named);
		frozen(v, keys, [...path, step], under ?? (!Array.isArray(value) && keys.includes(k) ? k : undefined), out, loose || named === undefined);
	}
	return out;
}

const unnamed = (held) => JSON.stringify([...held].filter(([, v]) => v.loose).map(([at, v]) => [at, v.value]));

// A frozen number only falls. ceiling-raise and budget-raise hold this for their own records; this is any data file.
function frozenFalls(x) {
	const paths = [x.set.frozen].flat();
	const keys = x.set.frozenKeys;
	if (!Array.isArray(keys) || !keys.length) throw new NotJudged("the option frozenKeys is not a list of keys");
	if (x.before === undefined) throw new NotJudged("there is no merge base");
	if (x.had === null || x.wasOptions === null) throw new NotJudged("the settings at the merge base can't be read");
	const dropped = (x.wasOptions?.frozenKeys ?? []).filter((k) => !keys.includes(k));
	if (dropped.length) x.skip(`frozenKeys no longer names ${dropped.join(" and ")}, which it named at the merge base`);
	const named = new Set();
	let held = 0;
	for (const path of some(paths, "the place frozen")) {
		const now = frozen(json(x.files, path), keys, []);
		for (const { key, value } of now.values()) if (typeof value === "number") named.add(key);
		held += now.size;
		const why = x.compare("frozen", path);
		if (why) {
			x.skip(why);
			continue;
		}
		if (!own(x.before, path)) continue;
		const old = frozen(json(x.before, path), keys, []);
		if (unnamed(old) !== unnamed(now)) x.skip(`${path}: a list row with no id, name, key or path can't be followed, so its numbers are not compared`);
		for (const [at, was] of old) {
			if (was.loose) continue;
			const row = now.get(at);
			if (typeof was.value !== "number" || !row) continue;
			if (typeof row.value !== "number") x.skip(`${path}: ${row.name} was ${was.value} and is no number now`);
			else if (row.value > was.value) x.at(path, `"${row.leaf}"`, `${row.name} rose from ${was.value} to ${row.value}: a frozen number only falls`);
		}
	}
	if (!held) throw new NotJudged(`no data file of the place frozen holds anything under ${keys.join(" or ")}`);
	for (const key of keys) if (!named.has(key)) x.skip(`no frozen number under the key ${key}`);
}

export const ENTRIES = {
	"gates-measures-1-1": numberPages,
	"gates-measures-1-2": frozenFalls,
	"supply-provenance-8": tokenCopies,
	"arch-shared-5-1": (x) => {
		for (const c of some(copies(x), x.set.copies)) {
			if (!c.reason || !c.until) x.at(x.set.copies, c.path, `${c.path} is listed with no ${c.reason ? "removal date" : "reason"}`);
			else if (!isDate(c.until)) x.at(x.set.copies, c.path, `${c.path}: the removal date ${c.until} is not a date (YYYY-MM-DD)`);
		}
	},
	"arch-shared-5-2": (x) => {
		if (!isDate(x.set.today)) throw new NotJudged("today is not a date");
		for (const c of some(copies(x), x.set.copies)) {
			if (c.until && !isDate(c.until)) x.at(x.set.copies, c.path, `${c.path}: the removal date ${c.until} is not a date, so it never passes`);
			else if (c.until && c.until < x.set.today) x.at(x.set.copies, c.path, `${c.path}: the removal date ${c.until} has passed; remove the copy or give it a new date`);
		}
	},
	"arch-shared-5-3": (x) => {
		const now = some(copies(x), x.set.copies);
		if (x.before === undefined) throw new NotJudged("there is no merge base");
		const was = own(x.before, x.set.copies) ? copies({ ...x, files: x.before }).length : 0;
		if (now.length > was) x.at(x.set.copies, now[now.length - 1].path, `${now.length} independent copies where the merge base had ${was}; the count only falls`);
	},
	"arch-shared-6": (x) => hashed(x, json(x.files, x.set.manifest), (p) => `${p} is not the copy its origin ships`),
	"arch-templates-1": (x) => {
		const lock = json(x.files, x.set.lock);
		const theirs = new Set(lock.owned ?? []);
		hashed(x, Object.fromEntries(Object.entries(lock.files ?? {}).filter(([p]) => !theirs.has(p))), (p) => `${p}: deleted or changed since the template wrote it`);
	},
	"arch-templates-3": (x) => {
		for (const q of some(json(x.files, x.set.questionFile), x.set.questionFile)) {
			if (q.type === "bool") x.at(x.set.questionFile, q.name, `question ${q.name} is a yes or no question`);
			else if (!x.set.questions.includes(q.name)) x.at(x.set.questionFile, q.name, `question ${q.name} is not one of the three`);
		}
	},
	"arch-templates-4": (x) => {
		const managed = new Set(lines(read(x.files, x.set.managed)));
		let compared = 0;
		for (const path of some(lines(read(x.files, x.set.skip)), x.set.skip)) {
			if (/[*?[]/.test(path)) x.skip(`${x.set.skip}: ${path} is a pattern, which is not read`);
			const origin = `${x.set.template}${path}`;
			if (own(x.files, origin)) compared++;
			if (managed.has(path) && own(x.files, path) && x.digest(path) === x.digest(origin)) x.at(path, "", `${path} is on the skip list and equals the template`);
		}
		if (!compared) throw new NotJudged("no template file of a skipped path is there to compare");
	},
	"code-duplication-2-1": (x) => {
		const gate = lines(read(x.files, x.set.gate)).filter((l) => /\bjscpd\b/.test(l));
		if (!gate.length) throw new NotJudged(`${x.set.gate} has no jscpd command`);
		if (!gate.some((l) => l.includes("--ignore-identifiers"))) x.at(x.set.gate, "jscpd", "the renamed-copy pass is not run");
	},
	"code-duplication-2-2": (x) => {
		const count = (text) => (/^\s*\d+\s*$/.test(text) ? Number(text) : lines(text).length);
		const now = count(read(x.files, x.set.baseline));
		if (x.before === undefined) throw new NotJudged("there is no merge base");
		const why = x.compare("baseline");
		if (why) throw new NotJudged(why);
		if (!own(x.before, x.set.baseline)) return;
		const was = count(x.before[x.set.baseline]);
		if (now > was) x.at(x.set.baseline, "", `the duplicate baseline grew from ${was} to ${now}`);
	},
	"supply-provenance-2": (x) => {
		let headed = 0;
		for (const path of x.scanned()) {
			const text = x.files[path];
			const all = text.split("\n");
			const n = all.slice(0, 5).findIndex((l) => /^\W*copied-from:\s/.test(l));
			if (n < 0) continue;
			headed++;
			const parts = /copied-from:\s+\S+@\S+\s+\S+\s+sha256:([0-9a-f]{64})\b/.exec(all[n]);
			if (!parts) x.at(path, "copied-from:", `${path}: the header lacks repository, version, path or hash`);
			else if (sha256(all.slice(n + 1).join("\n")) !== parts[1]) x.at(path, "copied-from:", `${path}: the copy differs from the hash in its header`);
		}
		if (!headed) throw new NotJudged("no file carries a copied-from header");
	},
	"supply-provenance-3": (x) => {
		let headed = 0;
		for (const path of x.scanned()) {
			if (path.split("/").slice(0, -1).some((d) => x.set.skipped.includes(d))) continue;
			const line = head(x.files[path]).find((l) => /^\W*(code )?generated\b.*do not edit/i.test(l));
			if (!line) continue;
			headed++;
			if (!/\d+\.\d+/.test(line)) x.at(path, line, `${path} does not name the version of its maker`);
		}
		if (!headed) throw new NotJudged("no file says it is generated");
	},
	"supply-provenance-4": (x) => {
		const commands = some(Object.keys(json(x.files, x.set.generators)), x.set.generators);
		const flows = Object.keys(x.files).filter((p) => p.startsWith(x.set.workflows) && /\.ya?ml$/.test(p)).sort();
		if (!flows.length) throw new NotJudged(`no workflow under ${x.set.workflows}`);
		for (const command of commands) {
			let runner;
			const held = flows.some((path) => {
				const all = lines(x.files[path]);
				const n = all.findIndex((l) => runs(l, command));
				if (n < 0) return false;
				runner ??= path;
				return all.slice(n).some((l) => compares(l, command));
			});
			if (!held) x.at(runner ?? flows[0], command, `CI does not regenerate and compare ${command}`);
		}
	},
	"supply-provenance-5": (x) => {
		const source = x.set.tokens;
		read(x.files, source);
		const record = own(x.files, x.set.vendored) ? json(x.files, x.set.vendored) : {};
		for (const path of Object.keys(x.files)) {
			if (path === source || basename(path) !== basename(source)) continue;
			const row = record[path];
			if (!row?.from || !row.version || row.sha256 !== x.digest(path)) x.at(path, "", `${path} is a token file with no record`);
		}
	},
	"web-states-8-1": (x) => {
		const lock = json(x.files, x.set.specLock);
		const locked = new Set(some(Object.values(lock), x.set.specLock));
		for (const path of x.blobs()) {
			if (!own(lock, path) && locked.has(x.digest(path))) x.at(path, "", `${path} is a second copy of a locked spec`);
		}
	},
	"web-states-8-2": (x) => hashed(x, json(x.files, x.set.specLock), (p) => `${p} differs from the locked spec`),
	"web-tokens-2": (x) => {
		const { tokens } = json(x.files, x.set.record);
		if (!tokens) throw new NotJudged(`${x.set.record} names no token package`);
		const locks = Object.keys(x.files).filter((p) => basename(p) === "package-lock.json");
		if (!locks.length) throw new NotJudged("no package-lock.json");
		let held = 0;
		const at = `node_modules/${tokens.package}`;
		for (const path of locks) {
			// A copy nested under another package or a workspace is locked too.
			for (const [name, entry] of Object.entries(json(x.files, path).packages ?? {})) {
				const locked = name === at || name.endsWith(`/${at}`) ? entry.version : undefined;
				if (locked) held++;
				if (locked && locked !== tokens.version) x.at(path, `"${name}"`, `${path} locks ${locked}, the record says ${tokens.version}`);
			}
		}
		if (!held) throw new NotJudged(`no package-lock.json holds ${tokens.package}`);
	},
	"docs-freshness-7-1": (x) => listed(x, "doc", "generated doc"),
	"docs-freshness-7-2": (x) => banner(x, "doc"),
	"gates-registry-12": (x) => listed(x, "board", "board"),
	"postgres-schema-4": (x) => listed(x, "catalogue", "catalogue"),
	"react-routing-1-1": (x) => listed(x, "routeTree", "route tree"),
	"react-routing-1-2": (x) => {
		const path = x.set.routeTree;
		if (!head(read(x.files, path)).some((l) => l.includes("@ts-nocheck"))) x.at(path, "", `${path} carries no no-check banner`);
	},
	"ts-schema-1-1": (x) => listed(x, "shape", "generated shape"),
	"ts-schema-1-2": (x) => {
		const path = x.set.packageFile;
		const manifest = json(x.files, path);
		const used = Object.keys({ ...manifest.dependencies, ...manifest.devDependencies }).filter((d) => x.set.schemaLibraries.includes(d));
		if (used.length > 1) x.at(path, `"${used[1]}"`, `${used.join(" and ")} are two schema libraries`);
	},
	"web-tokens-10-1": (x) => listed(x, "tokenOutput", "token output"),
	"web-tokens-10-2": (x) => banner(x, "tokenOutput"),
};

/**
 * input: {entries: [{entry, options?, places?, made?}], files: {path: text}, before?: {path: text}}.
 * before is undefined where there is no merge base; a path it lacks is a new file.
 */
export function check(input) {
	input = openInput(input);
	const findings = [];
	const notJudged = [];
	const notes = [];
	for (const { entry, options, places, basePlaces, baseOptions, made } of input.entries) {
		if (!own(ENTRIES, entry)) {
			notJudged.push({ entry, reason: "no such entry" });
			continue;
		}
		const found = [];
		const skipped = [];
		try {
			ENTRIES[entry](context(input, options, places, found, entry, skipped, basePlaces, notes, made, baseOptions));
			findings.push(...found);
			notJudged.push(...skipped);
		} catch (e) {
			// One entry's broken file does not take the others' findings with it.
			notJudged.push({ entry, reason: e instanceof NotJudged ? e.message : `its files are not in the form it reads (${e.message})` });
		}
	}
	return { findings, notJudged, ...(notes.length ? { notes } : {}) };
}
