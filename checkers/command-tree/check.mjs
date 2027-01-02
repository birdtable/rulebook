// The rulebook's checks over a program's stored command tree and the files beside it.
// check(input) reads nothing but input: the runner reads the files and fills `before`.
import { NotJudged, openInput, unlike } from "./input.mjs";

// Rule data an option may replace. Where files lie is never a default: it is a place.
const DEFAULTS = {
	base: ["add", "doctor", "help", "list", "logs", "remove", "run", "set", "setup", "show", "start", "status", "stop", "version"],
	banned: ["destroy", "get", "make"],
	words: ["command", "file", "id", "name", "path", "shell", "value"],
	spellings: [["dry-run", "dryrun"], ["json", "output-json"]],
	quantities: ["interval", "max-size", "size", "timeout", "ttl"],
	planFlags: ["dry", "dry-run", "preview"],
	rootGroup: "admin",
	ownerGroup: "owner",
	systems: ["darwin", "freebsd", "linux", "macos", "windows"],
	conformance: "Conformance",
	widths: [40, 80, 120],
};

const own = (o, k) => Object.prototype.hasOwnProperty.call(o, k);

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

const STATES = ["built", "planned"];

// The commands that are built and shown, each with its words after the program's name.
function commands(files, path, skip) {
	const tree = json(files, path);
	if (!Array.isArray(tree.commands)) throw new NotJudged(`${path} holds no commands`);
	for (const c of tree.commands) if (!STATES.includes(c.state)) skip(`${c.path} in ${path} has no state of ${STATES.join(" or ")}`);
	const cmds = tree.commands.filter((c) => c.state === "built" && !c.hidden).map((c) => ({ ...c, words: c.path.split(" ").slice(1) }));
	// Nothing read must not pass as nothing wrong.
	if (!cmds.length) throw new NotJudged(`${path} holds no built command`);
	return cmds;
}

const isGroup = (cmds, c) => cmds.some((d) => d.path.startsWith(`${c.path} `));

// A run of one entry: its settings, the tree, and a way to report.
function context(input, options, places, found, entry, skipped, had, notes) {
	// A place the program has not filled leaves the entry unjudged.
	const set = new Proxy({ ...DEFAULTS, ...options, ...places }, {
		get(all, key) {
			if (all[key] === undefined) throw new NotJudged(`the place ${String(key)} is not filled`);
			// A list or a word of another type, and a list with nothing in it, would judge nothing.
			const like = DEFAULTS[key];
			if (Array.isArray(like) && !(Array.isArray(all[key]) && all[key].length)) throw new NotJudged(`the option ${String(key)} is not a list with something in it`);
			if (typeof like === "string" && typeof all[key] !== "string") throw new NotJudged(`the option ${String(key)} is not a word`);
			return all[key];
		},
	});
	const skip = (reason) => skipped.add(reason);
	const at = (path, needle, message) => {
		const line = needle && own(input.files, path) ? lineOf(input.files[path], needle) : 1;
		found.push({ entry, path, line, message });
	};
	return {
		set,
		files: input.files,
		before: input.before,
		// Why the file of the place `key` can't be compared with the base's, or nothing where it can.
		compare: (key, path = set[key]) => {
			const { why, note } = unlike(input.files, input.before, had, key, set[key], path);
			if (note && !notes.some((n) => n.entry === entry && n.message === note)) notes.push({ entry, message: note });
			return why;
		},
		at,
		skip,
		tree: () => commands(input.files, set.tree, skip),
		inTree: (command, message) => at(set.tree, JSON.stringify(command.path), message),
	};
}

function flagsByName(cmds) {
	const by = new Map();
	for (const c of cmds) for (const f of c.flags ?? []) by.set(f.name, [...(by.get(f.name) ?? []), { command: c, type: f.type }]);
	return by;
}

// A flag with no type cannot be compared or weighed.
function untyped(x, name, uses) {
	for (const u of uses) if (typeof u.type !== "string" || !u.type) x.skip(`flag ${name} of ${u.command.path} has no type`);
}

function goldenOf(set, command, kind) {
	return set.golden.replaceAll("{command}", command.words.join("/")).replaceAll("{kind}", kind);
}

function needGolden(x, kind, wanted) {
	for (const c of x.tree()) {
		if (!wanted(c)) continue;
		const path = goldenOf(x.set, c, kind);
		// The pattern may hold `*`: a golden at each width.
		const like = glob(path);
		if (!Object.keys(x.files).some((p) => like.test(p))) x.at(path, "", `${c.path} has no ${kind} golden`);
	}
}

function row(x, keys) {
	const cmds = x.tree();
	const lacks = keys.filter((k) => !cmds.some((c) => own(c, k)));
	if (lacks.length) throw new NotJudged(`the command tree writes no ${lacks.join(", ")}`);
	return cmds;
}

function families(cmds) {
	const by = new Map();
	for (const c of cmds) {
		const name = c.words.length > 1 ? c.words[0] : c.words.join("");
		by.set(name, [...(by.get(name) ?? []), c]);
	}
	return by;
}

// What the tree at the merge base offered and this one no longer does.
function breaks(x) {
	if (x.before === undefined) throw new NotJudged("there is no merge base");
	const now = json(x.files, x.set.tree);
	const why = x.compare("tree");
	if (why) throw new NotJudged(why);
	// A tree that is new has taken nothing away.
	if (!own(x.before, x.set.tree)) return { out: [], raised: false };
	const old = json(x.before, x.set.tree);
	if (!Array.isArray(now.commands) || !Array.isArray(old.commands)) throw new NotJudged(`${x.set.tree} holds no commands`);
	const out = [];
	const fields = new Set(now.json_fields ?? []);
	for (const f of old.json_fields ?? []) if (!fields.has(f)) out.push({ what: `the --json field ${f} was removed`, field: true });
	for (const was of old.commands.filter((c) => c.state === "built" && !c.hidden)) {
		const is = now.commands.find((c) => c.path === was.path && c.state === "built" && !c.hidden);
		if (!is) {
			out.push({ what: `${was.path} was removed`, deprecated: was.deprecated });
			continue;
		}
		for (const f of was.flags ?? []) {
			const g = (is.flags ?? []).find((y) => y.name === f.name);
			if (!g) out.push({ what: `${was.path} --${f.name} was removed`, deprecated: f.deprecated || was.deprecated });
			else if (g.type !== f.type) out.push({ what: `${was.path} --${f.name} changed its type` });
		}
		for (const e of was.exits ?? []) {
			const g = (is.exits ?? []).find((y) => y.word === e.word);
			if (!g || g.code !== e.code) out.push({ what: `${was.path} changed the exit code of ${e.word}` });
		}
	}
	if (out.length && !(Number.isFinite(now.schema) && Number.isFinite(old.schema))) throw new NotJudged(`${x.set.tree}: schema is not a number`);
	return { out, raised: now.schema > old.schema };
}

function readers(x) {
	const who = read(x.files, x.set.readers).trim();
	if (who !== "owned" && who !== "independent") throw new NotJudged(`${x.set.readers} says neither owned nor independent`);
	return who;
}

function glob(pattern) {
	const body = pattern
		.split(/(\*\*\/|\*\*|\*)/)
		.map((p) => (p === "**/" ? "(?:.*/)?" : p === "**" ? ".*" : p === "*" ? "[^/]*" : p.replace(/[.+?^${}()|[\]\\]/g, "\\$&")))
		.join("");
	return new RegExp(`^${body}$`);
}

export const ENTRIES = {
	"cli-commands-11-1": (x) => {
		for (const [name, uses] of flagsByName(x.tree())) {
			untyped(x, name, uses);
			const other = uses.find((u) => u.type !== uses[0].type);
			if (other) x.inTree(other.command, `flag ${name}: ${other.type} in ${other.command.path}, ${uses[0].type} in ${uses[0].command.path}; one flag has one meaning`);
		}
	},
	"cli-commands-11-2": (x) => {
		for (const [name, uses] of flagsByName(x.tree())) {
			if (!x.set.quantities.includes(name)) continue;
			untyped(x, name, uses);
			for (const u of uses) if (/^(u?int|float)\d*$/.test(u.type)) x.inTree(u.command, `flag ${name} of ${u.command.path} is a bare ${u.type}; a duration or size carries its unit`);
		}
	},
	"cli-commands-11-3": (x) => {
		const by = flagsByName(x.tree());
		for (const [name, uses] of by) if (!/^[a-z][a-z0-9]*(-[a-z0-9]+)*$/.test(name)) x.inTree(uses[0].command, `flag ${name} is not lowercase and hyphenated`);
		for (const list of x.set.spellings) {
			const used = list.filter((n) => by.has(n));
			if (used.length > 1) x.inTree(by.get(used[0])[0].command, `flags ${used.join(" and ")} are two spellings of one concept`);
		}
	},
	"cli-commands-17": (x) => {
		for (const c of row(x, ["json_kind"])) {
			if (c.json_kind !== "plan") continue;
			for (const f of c.flags ?? []) if (x.set.planFlags.includes(f.name)) x.inTree(c, `${c.path} writes and takes --${f.name}; the plan is what a run without --apply prints`);
		}
	},
	"cli-commands-19-1": (x) => {
		const lines = json(x.files, x.set.doctor);
		for (const piece of some(json(x.files, x.set.installs), x.set.installs)) {
			if (!lines.some((l) => l.piece === piece)) x.at(x.set.doctor, "", `${piece} has no doctor line`);
		}
	},
	"cli-commands-19-2": (x) => {
		for (const l of some(json(x.files, x.set.doctor), x.set.doctor)) if (l.can_fail && !l.fix) x.at(x.set.doctor, JSON.stringify(l.piece), `${l.piece} can fail and names no fix`);
	},
	"cli-commands-19-3": (x) => {
		for (const t of some(json(x.files, x.set.topics), x.set.topics)) if (!t.sources?.length) x.at(x.set.topics, JSON.stringify(t.name), `help topic ${t.name} has no sources`);
	},
	"cli-commands-19-4": (x) => {
		// A group of commands is a subject the program manages. No topic at all is the same finding, for each of them.
		const topics = new Set(json(x.files, x.set.topics).map((t) => t.name));
		const subjects = new Set(x.tree().filter((c) => c.words.length > 1).map((c) => c.words[0]));
		for (const s of some([...subjects], `the command groups of ${x.set.tree}`)) if (!topics.has(s)) x.at(x.set.topics, "", `${s} is a group of commands and has no help topic`);
	},
	"cli-commands-20-1": (x) => {
		const cmds = x.tree();
		const rows = commandRows(read(x.files, x.set.readme), cmds);
		// A group's row stands for the commands under it.
		const held = (c) => rows.some((r) => r === c.path || r.startsWith(`${c.path} `) || (r.includes(" ") && c.path.startsWith(`${r} `)));
		for (const c of cmds) if (!held(c)) x.at(x.set.readme, "|", `${c.path} is in the tree and not in the table`);
	},
	"cli-commands-20-2": (x) => {
		const cmds = x.tree();
		const help = `${cmds[0].path.split(" ")[0]} help`;
		for (const r of commandRows(read(x.files, x.set.readme), cmds)) {
			if (r === help) continue;
			const near = cmds.filter((c) => r === c.path || r.startsWith(`${c.path} `)).sort((a, b) => b.path.length - a.path.length)[0];
			// A group's row, and a word after a group that names none of its commands.
			const group = cmds.some((c) => c.path.startsWith(`${r} `)) && r.includes(" ");
			const gone = near ? isGroup(cmds, near) && /^[a-z]/.test(r.slice(near.path.length + 1)) : !group;
			if (gone) x.at(x.set.readme, r, `the table names ${r}, which is no command`);
		}
	},
	"cli-commands-26-1": (x) => {
		const known = new Set([...x.set.base, ...Object.keys(json(x.files, x.set.verbs))]);
		const cmds = x.tree();
		for (const c of cmds) {
			const banned = c.words.find((w) => x.set.banned.includes(w));
			if (banned) x.inTree(c, `${c.path}: ${banned} is not a command name`);
			else if (!isGroup(cmds, c) && !c.words.some((w) => known.has(w))) x.inTree(c, `${c.path} has no verb of the base list or the program's table`);
		}
	},
	"cli-commands-26-2": (x) => {
		const cmds = x.tree();
		const words = [...x.set.words, ...[x.set["positional-words"]].flat()];
		for (const c of cmds) {
			// A flag's value is no positional.
			for (const [, word] of (c.positionals ?? "").replace(/--\S+ <[^>]*>/g, "").matchAll(/<([^>]+)>/g)) {
				if (!words.includes(word)) x.inTree(c, `${c.path} takes <${word}>; ids and names are positional, every other input is a flag`);
			}
		}
	},
	"cli-commands-27-1": (x) => {
		for (const c of row(x, ["root", "group"])) if (c.root && c.group === x.set.ownerGroup) x.inTree(c, `${c.path} needs root and sits in the owner group`);
	},
	"cli-commands-27-2": (x) => {
		// The group the tree writes, where it writes one, and the groups its path goes through.
		for (const c of x.tree()) {
			const group = [c.group, ...c.words.slice(0, -1)].find((g) => x.set.systems.includes(g));
			if (group) x.inTree(c, `${c.path} sits in a group named for a system (${group})`);
		}
	},
	"cli-commands-27-3": (x) => {
		for (const c of row(x, ["root", "group"])) if (!c.root && c.group === x.set.rootGroup) x.inTree(c, `${c.path} needs no root and sits in the root group`);
	},
	"cli-commands-29-1": (x) => {
		for (const [name, cmds] of families(row(x, ["order", "summary", "examples"]))) {
			const missing = [
				!name && "name",
				!cmds.some((c) => c.summary) && "summary",
				cmds.flatMap((c) => c.examples ?? []).length < 2 && "two examples",
				!cmds.some((c) => c.exits?.length) && "exit words",
				!cmds.some((c) => c.json_kind) && "JSON kind",
			].filter(Boolean);
			if (missing.length) x.inTree(cmds[0], `family ${name} has no ${missing.join(", ")}`);
		}
	},
	"cli-commands-29-2": (x) => {
		const taken = new Map();
		for (const [name, cmds] of families(row(x, ["order"]))) {
			const order = cmds.find((c) => c.order !== undefined)?.order;
			if (order === undefined) continue;
			if (taken.has(order)) x.inTree(cmds[0], `families ${taken.get(order)} and ${name} have the order ${order}`);
			taken.set(order, name);
		}
	},
	"cli-output-3-1": (x) => needGolden(x, "help", () => true),
	"cli-output-3-2": (x) => {
		row(x, ["json_kind"]);
		needGolden(x, "json", (c) => c.json_kind);
	},
	"cli-output-4-1": (x) => {
		if (readers(x) !== "owned") return;
		const { out, raised } = breaks(x);
		if (!raised) for (const b of out) x.at(x.set.tree, "", `${b.what} and the contract number did not rise`);
	},
	"cli-output-4-2": (x) => {
		// A change that stops calling its readers independent is still judged by what the base called them.
		const who = readers(x);
		if (x.before === undefined) throw new NotJudged("there is no merge base");
		if (who !== "independent") {
			const why = x.compare("readers");
			if (x.before[x.set.readers]?.trim() !== "independent") {
				if (why) throw new NotJudged(why);
				return;
			}
		}
		// The tree has no mark that says a --json field was deprecated.
		for (const b of breaks(x).out) if (!b.field && !b.deprecated) x.at(x.set.tree, "", `${b.what} and the base had not deprecated it`);
	},
	"cli-output-11": (x) => {
		const cmds = x.tree();
		// The help of a command or a group is its own output, whatever its examples name.
		const helps = [...new Set(cmds.flatMap((c) => c.words.map((_, i) => glob(goldenOf(x.set, { words: c.words.slice(0, i + 1) }, "help")))))];
		const goldens = Object.keys(x.files).filter((p) => p.endsWith(".golden")).map((p) => [p, x.files[p]]);
		some(goldens, "the golden files");
		const generated = json(x.files, x.set.generated);
		if (!Array.isArray(generated)) throw new NotJudged(`${x.set.generated} is not a list of files`);
		for (const [path, text] of goldens) {
			if (helps.some((r) => r.test(path)) || generated.includes(path)) continue;
			const lines = text.split("\n").map((l) => `${l.trim()} `);
			// A line names its longest command alone: `p key list` is not `p key` too.
			const longest = (l) => cmds.filter((c) => l.startsWith(`${c.path} `)).sort((a, b) => b.path.length - a.path.length)[0];
			const shown = [...new Set(lines.map(longest).filter(Boolean))];
			if (shown.length > 1) x.at(path, shown[1].path, `${path} lists ${shown.length} commands; only a group's own help and a generated file do`);
		}
	},
	"cli-environment-13": (x) => {
		// A call, and not the function's own declaration.
		const name = x.set.conformance.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
		const call = new RegExp(`\\b${name}\\((?<!\\bfunc\\s+(?:\\([^)]*\\)\\s*)?${name}\\()`);
		for (const program of new Set(x.tree().map((c) => c.path.split(" ")[0]))) {
			const folder = `${x.set.programFolder.replaceAll("{program}", program).replace(/\/$/, "")}/`;
			const sources = Object.keys(x.files).filter((p) => p.startsWith(folder) && p.endsWith(".go")).sort();
			if (!sources.length) throw new NotJudged(`no Go files under ${folder}`);
			const tests = sources.filter((p) => p.endsWith("_test.go"));
			if (!tests.some((p) => call.test(goCode(x.files[p])))) x.at(tests[0] ?? sources[0], "", `${program} has no test that calls ${x.set.conformance}`);
		}
	},
	"cli-look-8": (x) => {
		// `components` is the pattern of the component folders: a theme or a helper beside them is none.
		const like = [x.set.components].flat().map(glob);
		const all = Object.keys(x.files).flatMap((p) => p.split("/").slice(0, -1).map((_, i, parts) => parts.slice(0, i + 1).join("/")));
		for (const [i, r] of like.entries()) if (!all.some((f) => r.test(f))) x.skip(`the place components: ${[x.set.components].flat()[i]} matches no folder`);
		const folders = new Set(
			Object.keys(x.files).flatMap((p) => {
				const parts = p.split("/").slice(0, -1);
				return parts.map((_, i) => parts.slice(0, i + 1).join("/")).filter((f) => like.some((r) => r.test(f)));
			}),
		);
		if (!folders.size) throw new NotJudged(`no component folder matches ${x.set.components}`);
		for (const folder of folders) {
			for (const kind of ["plain", "roles"]) {
				for (const width of x.set.widths) {
					const path = `${folder}/testdata/${kind}-${width}`;
					if (!own(x.files, path)) x.at(path, "", `${folder} has no ${kind} golden at ${width}`);
				}
			}
		}
	},
	// An exit word is the code a machine reads: one word, one number, both ways.
	"docs-glossary-3": (x) => {
		const codes = new Map();
		const words = new Map();
		for (const c of row(x, ["exits"])) {
			for (const e of c.exits ?? []) {
				if (typeof e.word !== "string" || !Number.isInteger(e.code)) {
					x.skip(`an exit of ${c.path} has no word and code`);
					continue;
				}
				if (/\s/.test(e.word)) x.inTree(c, `${c.path}: the exit word "${e.word}" is a sentence, not a code`);
				if (!codes.has(e.word)) codes.set(e.word, e.code);
				else if (codes.get(e.word) !== e.code) x.inTree(c, `${c.path}: ${e.word} is ${e.code} here and ${codes.get(e.word)} elsewhere`);
				if (!words.has(e.code)) words.set(e.code, e.word);
				else if (words.get(e.code) !== e.word) x.inTree(c, `${c.path}: exit ${e.code} is ${e.word} here and ${words.get(e.code)} elsewhere`);
			}
		}
	},
	"tests-journeys-1-1": (x) => {
		const cmds = x.tree();
		const named = new Set(some(json(x.files, x.set.journeys).journeys, x.set.journeys).flatMap((j) => j.commands ?? []));
		for (const c of cmds) {
			const leaf = !cmds.some((d) => d.path.startsWith(`${c.path} `));
			if (leaf && !named.has(c.path)) x.inTree(c, `no journey names ${c.path}`);
		}
	},
	"tests-journeys-1-2": (x) => {
		const tracked = Object.keys(x.files);
		for (const j of some(json(x.files, x.set.journeys).journeys, x.set.journeys)) {
			if (!j.inputs?.length) x.at(x.set.journeys, JSON.stringify(j.name), `journey ${j.name} declares no inputs`);
			for (const i of j.inputs ?? []) {
				const like = glob(i);
				const folder = `${i.replace(/\/$/, "")}/`;
				if (!tracked.some((p) => like.test(p) || p.startsWith(folder))) x.at(x.set.journeys, i, `journey ${j.name}: ${i} matches no file`);
			}
		}
	},
	"tests-journeys-4": (x) => {
		for (const j of some(json(x.files, x.set.journeys).journeys, x.set.journeys)) {
			const missing = ["risk", "owner", "why_not_cheaper"].filter((k) => !j[k]);
			if (missing.length) x.at(x.set.journeys, JSON.stringify(j.name), `journey ${j.name} has no ${missing.join(", ")}`);
		}
	},
};

// A Go file without its comments and with its texts empty: what they say calls nothing. One left open runs to its end.
const GO_TEXT = /\/\*[\s\S]*?(?:\*\/|$)|\/\/[^\n]*|`[^`]*(?:`|$)|"(?:\\.|[^"\\\n])*"?|'(?:\\.|[^'\\\n])*'?/g;
const goCode = (text) => text.replace(GO_TEXT, (held) => (held.startsWith("/") ? " " : '""'));

// The first cells of the tables that name this program's commands; a README's other tables are not read.
function commandRows(text, cmds) {
	const program = `${cmds[0].path.split(" ")[0]} `;
	const tables = [];
	let open;
	for (const line of text.split("\n")) {
		if (!line.trim().startsWith("|")) {
			open = undefined;
			continue;
		}
		if (!open) tables.push((open = []));
		open.push(line.split("|")[1].replaceAll("`", "").trim());
	}
	const rows = tables.map((t) => t.slice(2)).filter((t) => t.some((r) => r.startsWith(program))).flat();
	return some(rows, "the README's command table");
}

/**
 * input: {entries: [{entry, options?, places?}], files: {path: text}, before?: {path: text}}.
 * before is undefined where there is no merge base; a path it lacks is a new file.
 */
export function check(input) {
	input = openInput(input);
	const findings = [];
	const notJudged = [];
	const notes = [];
	for (const { entry, options, places, basePlaces } of input.entries) {
		if (!own(ENTRIES, entry)) {
			notJudged.push({ entry, reason: "no such entry" });
			continue;
		}
		const found = [];
		const skipped = new Set();
		try {
			ENTRIES[entry](context(input, options, places, found, entry, skipped, basePlaces, notes));
			findings.push(...found);
			for (const reason of skipped) notJudged.push({ entry, reason });
		} catch (e) {
			// One entry's broken file does not take the others' findings with it.
			notJudged.push({ entry, reason: e instanceof NotJudged ? e.message : `its files are not in the form it reads (${e.message})` });
		}
	}
	return { findings, notJudged, ...(notes.length ? { notes } : {}) };
}
