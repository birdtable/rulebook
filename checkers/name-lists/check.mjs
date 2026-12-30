// The checks of a name or a list the project keeps, against its code.
// check(input) reads nothing but input: it starts no program and reads no disk.
// A project's word is compared as a whole word and is never put into a pattern.
import { NotJudged, openInput, scanned } from "./input.mjs";

const own = (o, k) => Object.prototype.hasOwnProperty.call(o, k);
const DEFAULTS = { services: "services", "write-list": "writes.json", "edge-folder": "edge" };
const CODE = /\.(go|py|astro|liquid|[cm]?[jt]s|[jt]sx|sql)$/;
const TEST = /(_test\.go$|\.(test|spec)\.[cm]?[jt]sx?$|(^|\/)(test|tests|testdata|__tests__|fixtures|node_modules|vendor)\/)/;

// A table a statement writes. UPDATE counts only with its SET, since "update" is also a word of prose.
const WRITES = [
	/\binsert\s+(?:or\s+(?:replace|ignore)\s+)?into\s+["`]?([A-Za-z_][\w.]*)/gi,
	/\bdelete\s+from\s+["`]?([A-Za-z_][\w.]*)/gi,
	/\bupdate\s+["`]?([A-Za-z_][\w.]*)["`]?\s+set\b/gi,
];

const lineOf = (text, at) => text.slice(0, at).split("\n").length;
const words = (text) => new Set(text.split(/[^\w.-]+/).flatMap((w) => [w, w.replace(/^[.-]+|[.-]+$/g, "")]));
const strings = (value, what) => {
	if (!Array.isArray(value) || value.some((v) => typeof v !== "string" || !v)) throw new NotJudged(`${what} is not a list of names`);
	return value;
};

// services answers each service of the tree with its code files and its list. A folder named shared is no service.
function services(input, set) {
	const root = `${set.services.replace(/\/+$/, "")}/`;
	const found = new Map();
	for (const path of scanned(input)) {
		if (!path.startsWith(root)) continue;
		const [name, ...rest] = path.slice(root.length).split("/");
		if (rest.length === 0 || name === "shared") continue;
		if (!found.has(name)) found.set(name, { name, list: `${root}${name}/${set["write-list"]}`, code: [] });
		if (CODE.test(path) && !TEST.test(path)) found.get(name).code.push(path);
	}
	if (found.size === 0) throw new NotJudged(`no service is under ${root}`);
	if (![...found.values()].some((s) => s.code.length)) throw new NotJudged(`no code is under ${root}`);
	return [...found.values()];
}

// listOf answers a service's list, or undefined where it has none.
function listOf(input, service) {
	if (!own(input.files, service.list)) return undefined;
	let list;
	try {
		list = JSON.parse(input.files[service.list]);
	} catch (error) {
		if (error instanceof NotJudged) throw error;
		throw new NotJudged(`${service.list} is not JSON`);
	}
	if (list === null || typeof list !== "object" || Array.isArray(list)) throw new NotJudged(`${service.list} is not an object`);
	const flows = list.flows ?? {};
	if (typeof flows !== "object" || Array.isArray(flows)) throw new NotJudged(`${service.list}: flows is not an object`);
	return {
		stores: strings(list.stores, `${service.list}: stores`),
		events: strings(list.events, `${service.list}: events`),
		flows: Object.entries(flows).map(([name, of]) => [name, strings(of, `${service.list}: flow ${name}`)]),
	};
}

// writeList: each service's list names what its statements write, and nothing its code does not name.
function writeList(input, set) {
	const found = [];
	const all = services(input, set);
	const names = new Set(all.map((s) => s.name));
	for (const service of all) {
		const list = listOf(input, service);
		if (list === undefined) {
			found.push({ path: service.list, line: 1, message: `${service.name} has no list of the stores and event families it writes` });
			continue;
		}
		const said = new Set();
		for (const path of service.code) {
			const text = input.files[path];
			for (const word of words(text)) said.add(word);
			for (const pattern of WRITES) {
				for (const hit of text.matchAll(pattern)) {
					const table = hit[1];
					if (list.stores.includes(table)) continue;
					found.push({ path, line: lineOf(text, hit.index), message: `${service.name} writes ${table}, which its list does not name` });
				}
			}
		}
		for (const name of [...list.stores, ...list.events]) {
			if (!said.has(name)) found.push({ path: service.list, line: 1, message: `${name} is listed and no code of ${service.name} names it` });
		}
		for (const [flow, of] of list.flows) {
			for (const other of of) {
				if (!names.has(other)) found.push({ path: service.list, line: 1, message: `flow ${flow} includes ${other}, which is no service` });
			}
		}
	}
	return found;
}

// A table a statement reads or writes.
const TOUCHES = [...WRITES, /\b(?:from|join)\s+["`]?([A-Za-z_][\w.]*)/gi];

// The "from" of an import or a re-export is no statement's: Python's, then JavaScript's, on one line or closing
// a list that runs over several.
const IMPORTS = [
	/^[ \t]*from[ \t]+[\w.]+[ \t]+import\b/gm,
	/^[ \t]*(?:import|export)(?:[ \t]+type)?[ \t]*[\w$*{][^"'`;]*?\bfrom[ \t]*["'][^"'\n]*["']/gm,
	/^[ \t]*\}[ \t]*from[ \t]*["'][^"'\n]*["']/gm,
];
// What is passed over keeps its length and its lines, so that a finding's line stays right.
const withoutImports = (text) => IMPORTS.reduce((rest, pattern) => rest.replace(pattern, (m) => m.replace(/[^\n]/g, " ")), text);

// ownTables: a table has one owning service, the one whose list names it, and no other service's statement
// reads or writes it. A table no list names is write-list's to report.
function ownTables(input, set) {
	const found = [];
	const all = services(input, set).map((service) => ({ ...service, stores: listOf(input, service)?.stores ?? [] }));
	if (!all.some((service) => own(input.files, service.list))) throw new NotJudged("no service has a list");
	const owner = new Map();
	for (const service of all) {
		for (const table of service.stores) {
			if (owner.has(table)) found.push({ path: service.list, line: 1, message: `${table} is listed by ${owner.get(table)} and ${service.name}: a table has one owner` });
			else owner.set(table, service.name);
		}
	}
	for (const service of all) {
		for (const path of service.code) {
			const text = withoutImports(input.files[path]);
			for (const pattern of TOUCHES) {
				for (const hit of text.matchAll(pattern)) {
					const table = hit[1];
					if (service.stores.includes(table) || !owner.has(table)) continue;
					found.push({ path, line: lineOf(text, hit.index), message: `${service.name} touches ${table}, which ${owner.get(table)} owns` });
				}
			}
		}
	}
	return found;
}

// The questions a program asks a terminal, as source writes them or as the raw byte: cursor position, device
// attributes, window size, and the colour queries, which end in "?".
const QUERY = /(?:\x1b|\\(?:x1[bB]|033|u001[bB]|u\{1[bB]\}|e))(?:\[(?:\??6n|[>=]?0?c|1[468]t)|\](?:1[0-9]|4;\d+);\?)/g;

// terminalQueries: only the rendering package (place "rendering") asks the terminal anything.
function terminalQueries(input, set) {
	if (typeof set.rendering !== "string" || !set.rendering) throw new NotJudged("no rendering package is named");
	const rendering = `${set.rendering.replace(/\/+$/, "")}/`;
	if (codeFiles(input).length === 0) throw new NotJudged("no code is there to read");
	const found = [];
	for (const path of scanned(input)) {
		if (!CODE.test(path) || TEST.test(path) || path.startsWith(rendering)) continue;
		const text = input.files[path];
		for (const hit of text.matchAll(QUERY)) {
			found.push({ path, line: lineOf(text, hit.index), message: `the terminal is asked a question outside ${rendering}` });
		}
	}
	return found;
}

// The functions a key layer exports: each is one query's. Python's are the top-level ones with no leading "_".
const EXPORTS = [
	/^(?:async[ \t]+)?def[ \t]+([A-Za-z]\w*)[ \t]*\(/gm,
	/^func\s+(?:\([^)]*\)\s*)?([A-Z]\w*)\s*[([]/gm,
	/^export\s+(?:async\s+)?function\s+(\w+)/gm,
	/^export\s+const\s+(\w+)\s*(?::[^=]*)?=\s*(?:async\s*)?(?:\([^)]*\)|\w+)\s*(?::[^=]*)?=>/gm,
];

// accessPatterns: every function of the key layer (place "key-layer") has a line in the checked-in list (place
// "access-patterns"), [{"pattern": "...", "function": "..."}], and every line has its function.
function accessPatterns(input, set) {
	const at = set["access-patterns"];
	const layer = set["key-layer"];
	if (typeof at !== "string" || typeof layer !== "string" || !at || !layer) throw new NotJudged("no list of access patterns or no key layer is named");
	const root = `${layer.replace(/\/+$/, "")}/`;
	const code = scanned(input).filter((path) => path.startsWith(root) && CODE.test(path) && !TEST.test(path));
	if (code.length === 0) throw new NotJudged(`no code is under ${root}`);
	if (!own(input.files, at)) return [{ path: at, line: 1, message: "there is no list of access patterns" }];
	let lines;
	try {
		lines = JSON.parse(input.files[at]);
	} catch (error) {
		if (error instanceof NotJudged) throw error;
		throw new NotJudged(`${at} is not JSON`);
	}
	if (!Array.isArray(lines) || lines.some((l) => typeof l?.pattern !== "string" || typeof l?.function !== "string")) {
		throw new NotJudged(`${at} is not a list of patterns with their functions`);
	}
	const listed = new Set(lines.map((l) => l.function));
	const there = new Set();
	const found = [];
	for (const path of code) {
		const text = input.files[path];
		for (const pattern of EXPORTS) {
			for (const hit of text.matchAll(pattern)) {
				there.add(hit[1]);
				if (!listed.has(hit[1])) found.push({ path, line: lineOf(text, hit.index), message: `${hit[1]} answers no line of ${at}` });
			}
		}
	}
	for (const name of listed) {
		if (!there.has(name)) found.push({ path: at, line: 1, message: `a line names ${name}, which is no function of ${root}` });
	}
	return found;
}

// rowsOf answers a checked-in list of objects the project names at a place, or undefined where the file is not there.
function rowsOf(input, set, place) {
	const at = set[place];
	if (typeof at !== "string" || !at) throw new NotJudged(`no ${place} is named`);
	if (!own(input.files, at)) return { at, rows: undefined };
	let rows;
	try {
		rows = JSON.parse(input.files[at]);
	} catch (error) {
		if (error instanceof NotJudged) throw error;
		throw new NotJudged(`${at} is not JSON`);
	}
	if (!Array.isArray(rows) || rows.some((r) => r === null || typeof r !== "object")) throw new NotJudged(`${at} is not a list`);
	return { at, rows };
}

const codeFiles = (input) => scanned(input).filter((path) => CODE.test(path) && !TEST.test(path));

// An environment variable read by a name written out.
const ENV = /(?:\bos\.(?:Getenv|LookupEnv)\(\s*|\bos\.environ(?:\.get\(\s*|\[)|\bos\.getenv\(\s*|\bprocess\.env\[|\bimport\.meta\.env\[)["'`]([A-Za-z_]\w*)["'`]|\b(?:process|import\.meta)\.env\.([A-Za-z_]\w*)/g;

// settings: every key and variable of the list (place "settings"), [{"key" or "env", "default", "refused"}], says
// its default and what refuses it, has a row in the doc (place "settings-doc") and is named by some code; every
// variable the code reads is in the list.
function settings(input, set) {
	const { at, rows } = rowsOf(input, set, "settings");
	if (rows === undefined) return [{ path: at, line: 1, message: "there is no list of keys and variables" }];
	const doc = set["settings-doc"];
	if (typeof doc !== "string" || !own(input.files, doc)) throw new NotJudged("no doc of the keys and variables is there");
	const documented = new Set();
	for (const line of input.files[doc].split("\n")) {
		const cell = /^\s*\|\s*`([^`]+)`\s*\|/.exec(line);
		if (cell) documented.add(cell[1]);
	}
	const said = new Set();
	const found = [];
	const listed = new Set(rows.map((r) => r.env).filter(Boolean));
	for (const path of codeFiles(input)) {
		const text = input.files[path];
		for (const word of words(text)) for (const part of [word, ...word.split(".")]) said.add(part);
		for (const hit of text.matchAll(ENV)) {
			const name = hit[1] ?? hit[2];
			if (!listed.has(name)) found.push({ path, line: lineOf(text, hit.index), message: `${name} is read and not in ${at}` });
		}
	}
	for (const row of rows) {
		const name = row.key ?? row.env;
		if (typeof name !== "string" || !name) throw new NotJudged(`${at}: a row names no key and no variable`);
		const say = (message) => found.push({ path: at, line: 1, message: `${name} ${message}` });
		if (!own(row, "default")) say("says no default");
		if (typeof row.refused !== "string" || !row.refused) say("does not say what refuses it");
		if (!documented.has(name)) say(`has no row in ${doc}`);
		if (!said.has(name) && !said.has(name.split(".").at(-1))) say("has no reader");
	}
	if (found.length === 0 && codeFiles(input).length === 0) throw new NotJudged("no code is there to read");
	return found;
}

const AFTER_A_FAILURE = ["rolls-back", "resumes", "no-rollback"];

// multiStep: every command of the table (place "command-table"), [{"command", "multiStep", "failure"}], says
// whether it takes several steps, and one that does says what a failure leaves.
function multiStep(input, set) {
	const { at, rows } = rowsOf(input, set, "command-table");
	if (rows === undefined) return [{ path: at, line: 1, message: "there is no command table" }];
	if (rows.length === 0) throw new NotJudged(`${at} holds no command`);
	const found = [];
	for (const row of rows) {
		if (typeof row.command !== "string" || !row.command) throw new NotJudged(`${at}: a row names no command`);
		const say = (message) => found.push({ path: at, line: 1, message: `${row.command} ${message}` });
		if (typeof row.multiStep !== "boolean") say("does not say whether it takes several steps");
		else if (row.multiStep && !AFTER_A_FAILURE.includes(row.failure)) say(`takes several steps and says none of ${AFTER_A_FAILURE.join(", ")}`);
	}
	return found;
}

const DECLARES = /^[ \t]*(?:export\s+)?(?:declare\s+)?(?:type|interface|class)\s+([A-Za-z_]\w*)/gm;

// declarationAt is a declaration's text: to the brace that closes its first one, or its line where it opens none.
function declarationAt(text, from) {
	const open = text.indexOf("{", from);
	const end = text.indexOf("\n", from);
	if (open < 0 || (end >= 0 && open > end)) return text.slice(from, end < 0 ? text.length : end);
	let depth = 0;
	for (let i = open; i < text.length; i++) {
		if (text[i] === "{") depth++;
		else if (text[i] === "}" && --depth === 0) return text.slice(from, i + 1);
	}
	return text.slice(from);
}

// recordHeader: every record type (option "records") holds the one shared header type (option "record-header").
function recordHeader(input, set) {
	const records = strings(set.records ?? [], "records");
	const header = set["record-header"];
	if (records.length === 0 || typeof header !== "string" || !header) throw new NotJudged("no record types or no header type is named");
	const there = new Set();
	const found = [];
	for (const path of codeFiles(input)) {
		const text = input.files[path];
		for (const hit of text.matchAll(DECLARES)) {
			const name = hit[1];
			if (!records.includes(name)) continue;
			there.add(name);
			const held = declarationAt(text, hit.index + hit[0].length).split(/\W+/);
			if (!held.includes(header)) found.push({ path, line: lineOf(text, hit.index + hit[0].length), message: `${name} does not hold ${header}` });
		}
	}
	for (const name of records) {
		if (!there.has(name)) found.push({ path: ".", line: 1, message: `${name} is named as a record type and no code declares it` });
	}
	return found;
}

const under = (folder) => `${folder.replace(/\/+$/, "")}/`;

const place = (set, name) => {
	if (typeof set[name] !== "string" || !set[name]) throw new NotJudged(`no ${name} is named`);
	return under(set[name]);
};

// The names a project gives a word scan. Each is one word: it is compared with the code's whole words.
function wordsOf(value, what) {
	const list = strings(value ?? [], what);
	if (list.length === 0) throw new NotJudged(`no ${what} are named`);
	const odd = list.find((w) => !/^\w+$/.test(w));
	if (odd !== undefined) throw new NotJudged(`${what}: ${odd} is not one word`);
	return list;
}

// wordHits answers each whole word of the files that is wanted, once a line. as folds a word before it is compared.
function wordHits(input, paths, wanted, as = (w) => w) {
	const want = new Set(wanted.map(as));
	const found = [];
	for (const path of paths) {
		input.files[path].split("\n").forEach((line, i) => {
			for (const word of new Set(line.match(/\w+/g) ?? [])) if (want.has(as(word))) found.push({ path, line: i + 1, word });
		});
	}
	return found;
}

// sharedWords: the shared package (place "shared") holds none of the program's words (option "domain-words").
function sharedWords(input, set) {
	const shared = place(set, "shared");
	const paths = codeFiles(input).filter((path) => path.startsWith(shared));
	if (paths.length === 0) throw new NotJudged(`no code is under ${shared}`);
	return wordHits(input, paths, wordsOf(set["domain-words"], "domain-words"), (w) => w.toLowerCase()).map(({ path, line, word }) => ({
		path,
		line,
		message: `${word} is a word of the program, in the shared package`,
	}));
}

// foreignEnums: a service writes another's enum words (option "enums", [{"service", "words"}]) only in its edge
// folder (option "edge-folder").
function foreignEnums(input, set) {
	const enums = set.enums;
	if (!Array.isArray(enums) || enums.length === 0) throw new NotJudged("no producer's enum words are named");
	const produced = enums.map((e) => ({ service: e?.service, words: wordsOf(e?.words, "enum words") }));
	const all = services(input, set);
	const stranger = produced.find((p) => !all.some((s) => s.name === p.service));
	if (stranger !== undefined) throw new NotJudged(`enums name ${stranger.service}, which is no service`);
	const found = [];
	for (const service of all) {
		const edge = `${set.services.replace(/\/+$/, "")}/${service.name}/${under(set["edge-folder"])}`;
		const paths = service.code.filter((path) => !path.startsWith(edge));
		const mine = new Set(produced.filter((p) => p.service === service.name).flatMap((p) => p.words));
		for (const other of produced) {
			if (other.service === service.name) continue;
			const theirs = other.words.filter((w) => !mine.has(w));
			for (const { path, line, word } of wordHits(input, paths, theirs)) {
				found.push({ path, line, message: `${word} is ${other.service}'s word, copied outside ${edge}` });
			}
		}
	}
	return found;
}

// outside: the names of option <names> stand in no code but the owner's (place <owner>).
function outside(input, set, names, owner, message) {
	const own = place(set, owner);
	const wanted = wordsOf(Array.isArray(set[names]) || set[names] === undefined ? set[names] : [set[names]], names);
	const paths = codeFiles(input).filter((path) => !path.startsWith(own));
	const found = wordHits(input, paths, wanted).map(({ path, line, word }) => ({ path, line, message: `${word} ${message} ${own}` }));
	// An owner with no code may have been renamed: finding nothing then says nothing.
	if (found.length === 0 && !codeFiles(input).some((path) => path.startsWith(own))) throw new NotJudged(`no code is under ${own}`);
	return found;
}

const visibilityOwner = (input, set) => outside(input, set, "visibility-functions", "visibility-owner", "decides what a field shows, outside");
const jobRuns = (input, set) => outside(input, set, "job-run-table", "job-recorder", "is the job runs' table, named outside");

// How a function is declared: Go, JavaScript's three ways, a class's method, Python.
const FUNCTIONS = [
	/^func[ \t]+(?:\([^)\n]*\)[ \t]*)?(\w+)[ \t]*[([]/gm,
	/^[ \t]*(?:export[ \t]+)?(?:default[ \t]+)?(?:async[ \t]+)?function[ \t]*\*?[ \t]*(\w+)/gm,
	/^[ \t]*(?:export[ \t]+)?const[ \t]+(\w+)[ \t]*(?::[^=\n]*)?=[ \t]*(?:async[ \t]*)?(?:\(|\w+[ \t]*=>)/gm,
	/^[ \t]+(?:(?:public|private|protected|static|async)[ \t]+)*(\w+)[ \t]*\([^\n]*\)[ \t]*(?::[^\n{]*)?\{[ \t]*$/gm,
	/^[ \t]*(?:async[ \t]+)?def[ \t]+(\w+)[ \t]*\(/gm,
];

// functionAt is a declaration's text in formatted code: its first line, the lines indented past it, and those at
// its own indent that close a bracket. A closing line that opens no further block is the last.
function functionAt(text, from) {
	const [first, ...rest] = text.slice(from).split("\n");
	const indent = (line) => line.length - line.trimStart().length;
	const mine = indent(first);
	const held = [first];
	for (const line of rest) {
		const closes = indent(line) === mine && /^[)\]}]/.test(line.trimStart());
		if (line.trim() !== "" && indent(line) <= mine && !closes) break;
		held.push(line);
		if (closes && !/[{(\[:]$/.test(line.trimEnd())) break;
	}
	return held.join("\n");
}

// liveReads: each read that must not see an ended item (option "live-reads", function names) names the attribute
// that says when an item ends (option "ttl-attribute").
function liveReads(input, set) {
	const reads = wordsOf(set["live-reads"], "live-reads");
	const [attribute] = wordsOf(set["ttl-attribute"] === undefined ? [] : [set["ttl-attribute"]], "ttl-attribute");
	const there = new Set();
	const found = [];
	for (const path of codeFiles(input)) {
		const text = input.files[path];
		for (const pattern of FUNCTIONS) {
			for (const hit of text.matchAll(pattern)) {
				const name = hit[1];
				if (!reads.includes(name)) continue;
				there.add(name);
				if (!(functionAt(text, hit.index).match(/\w+/g) ?? []).includes(attribute)) {
					found.push({ path, line: lineOf(text, hit.index), message: `${name} must not see an ended item and does not name ${attribute}` });
				}
			}
		}
	}
	for (const name of reads) {
		if (!there.has(name)) found.push({ path: ".", line: 1, message: `${name} is named as a read and no code declares it` });
	}
	return found;
}

const ENTRIES = {
	"live-reads": liveReads,
	"shared-words": sharedWords,
	"foreign-enums": foreignEnums,
	"visibility-owner": visibilityOwner,
	"job-runs": jobRuns,
	"write-list": writeList,
	"own-tables": ownTables,
	"terminal-queries": terminalQueries,
	"access-patterns": accessPatterns,
	settings,
	"multi-step": multiStep,
	"record-header": recordHeader,
};

export function check(raw) {
	const input = openInput(raw);
	const findings = [];
	const notJudged = [];
	for (const { entry, options, places } of input.entries) {
		if (!own(ENTRIES, entry)) {
			notJudged.push({ entry, reason: "no such entry" });
			continue;
		}
		try {
			findings.push(...ENTRIES[entry](input, { ...DEFAULTS, ...options, ...places }).map((f) => ({ entry, ...f })));
		} catch (error) {
			notJudged.push({ entry, reason: error instanceof NotJudged ? error.message : `the entry could not read a file: ${error.message}` });
		}
	}
	return { findings, notJudged };
}
