// Checks on a program's committed contract: its API and event schemas as JSON, its readers file and its pins.
// Nothing here reads a disk or starts a program.
import { posix } from "node:path";
import { NotJudged, openInput, renamed } from "./input.mjs";

// Rule data an option may add to. Where files lie is never a default: it is a place.
const ENVELOPE = ["schema_version", "event_id", "actor"];
const PLACE_WORDS = ["short", "tile", "card", "heading", "tab", "bar"];
const DRAWN_TEXT = ["phrase", "text"];
const UNITS =
	"ns us ms s sec secs seconds minutes hours days weeks b bytes kb mb gb tb kib mib gib bps pct percent ratio watts w kwh wh volts v amps hz khz mhz ghz celsius c px cents".split(" ");
const UNITLESS = ["count", "id", "ids", "version"];
const METHODS = ["get", "put", "post", "delete", "options", "head", "patch", "trace"];

const isObject = (v) => v !== null && typeof v === "object" && !Array.isArray(v);
const own = (o, k) => isObject(o) && Object.hasOwn(o, k);
const words = (name) => name.replace(/([a-z0-9])([A-Z])|([A-Z])([A-Z][a-z])/g, "$1$3 $2$4").toLowerCase().split(/[^a-z0-9]+/).filter(Boolean);
const plain = (name) => words(name).join("");

function glob(pattern) {
	const source = pattern.replace(/\*\*\/|\*\*|\*|[.+?^${}()|[\]\\]/g, (m) =>
		m === "**/" ? "(?:.*/)?" : m === "**" ? ".*" : m === "*" ? "[^/]*" : `\\${m}`,
	);
	return new RegExp(`^${source}$`);
}

function list(options, name, base) {
	const added = options?.[name] ?? [];
	if (!Array.isArray(added) || added.some((w) => typeof w !== "string")) throw new NotJudged(`the option ${name} is not a list of words`);
	return [...base, ...added.map((w) => w.toLowerCase())];
}

const lineOf = (text, name) => Math.max(0, text.split("\n").findIndex((l) => l.includes(JSON.stringify(name)))) + 1;

function parse(files, path) {
	try {
		return JSON.parse(files[path]);
	} catch (e) {
		if (e instanceof NotJudged) throw e;
		throw new NotJudged(`${path} is not JSON`);
	}
}

// The node a $ref leads to, in this file or in another tracked file beside it.
function follow(files, file, doc, node) {
	const seen = new Set();
	while (own(node, "$ref")) {
		const [to, pointer = ""] = String(node.$ref).split("#");
		if (to) {
			const next = posix.normalize(posix.join(posix.dirname(file), to));
			if (!Object.hasOwn(files, next)) throw new NotJudged(`${file} refers to ${node.$ref}, which is not there`);
			[file, doc] = [next, parse(files, next)];
		}
		const at = `${file}#${pointer}`;
		if (seen.has(at)) throw new NotJudged(`${file} refers to itself`);
		seen.add(at);
		node = pointer.split("/").filter(Boolean).reduce((n, k) => n?.[k.replaceAll("~1", "/").replaceAll("~0", "~")], doc);
		if (node === undefined) throw new NotJudged(`${file} has nothing at #${pointer}`);
	}
	return { file, doc, node };
}

// A schema with its references followed and its allOf parts joined. `key` tells one schema from another.
function shape(files, { file, doc, node }, seen = new Set()) {
	const at = follow(files, file, doc, node);
	const out = { type: undefined, properties: new Map(), required: new Set(), items: undefined, deprecated: at.node?.deprecated === true, key: at.node };
	if (!isObject(at.node) || seen.has(at.node)) return out;
	seen.add(at.node);
	const here = (child) => ({ file: at.file, doc: at.doc, node: child });
	out.type = at.node.type === undefined ? undefined : [at.node.type].flat().sort().join(" or ");
	for (const [name, child] of Object.entries(at.node.properties ?? {})) out.properties.set(name, here(child));
	for (const name of at.node.required ?? []) out.required.add(name);
	if (at.node.items !== undefined) out.items = here(at.node.items);
	for (const part of at.node.allOf ?? []) {
		const more = shape(files, here(part), seen);
		out.type ??= more.type;
		out.items ??= more.items;
		for (const [name, child] of more.properties) out.properties.set(name, child);
		for (const name of more.required) out.required.add(name);
	}
	return out;
}

// Every field a document names, with its schema: the keys of each `properties` and each parameter.
function fields(node, out = [], under) {
	if (Array.isArray(node)) for (const child of node) fields(child, out);
	if (!isObject(node)) return out;
	if (typeof node.name === "string" && typeof node.in === "string") out.push([node.name, node.schema]);
	for (const [key, child] of Object.entries(node)) {
		// Under `responses`, `default` is an answer and not a default value.
		if (["example", "examples", "enum", "const"].includes(key) || (key === "default" && under !== "responses")) continue;
		if (key === "properties" && isObject(child)) {
			for (const [name, schema] of Object.entries(child)) {
				out.push([name, schema]);
				fields(schema, out);
			}
		} else fields(child, out, key);
	}
	return out;
}

function context(input, entry, options, places, basePlaces, found) {
	const place = (name) => {
		const value = places?.[name];
		if (value === undefined || value.length === 0) throw new NotJudged(`the place ${name} is not filled`);
		return [value].flat();
	};
	const under = (name, files) => {
		const patterns = place(name).map(glob);
		return Object.keys(files).filter((p) => patterns.some((g) => g.test(p))).sort();
	};
	return {
		options,
		files: input.files,
		place,
		under,
		// The files of a place, parsed. A place with no file is not a pass.
		docs: (name) => {
			const paths = under(name, input.files);
			if (!paths.length) throw new NotJudged(`no file of the place ${name} is there`);
			return paths.map((path) => ({ path, doc: parse(input.files, path), text: input.files[path] }));
		},
		base: (...names) => {
			if (input.before === undefined) throw new NotJudged("there is no merge base");
			for (const name of names) {
				const why = renamed(basePlaces, name, place(name));
				if (why) throw new NotJudged(why);
			}
			return input.before;
		},
		at: (path, line, message) => found.push({ entry, path, line, message }),
	};
}

function eventEnvelope(x) {
	const wanted = list(x.options, "fields", ENVELOPE);
	for (const { path, doc } of x.docs("event-schemas")) {
		const schema = shape(x.files, { file: path, doc, node: doc });
		const has = new Set([...schema.properties.keys()].map(plain));
		const must = new Set([...schema.required].map(plain));
		for (const name of wanted) {
			if (!has.has(plain(name))) x.at(path, 1, `${path}: the payload has no ${name}`);
			else if (!must.has(plain(name))) x.at(path, 1, `${path}: the payload does not require ${name}`);
		}
	}
}

function eventOneDefinition(x) {
	const titles = new Map();
	for (const { path, doc, text } of x.docs("event-schemas")) {
		if (typeof doc?.title !== "string" || !doc.title) throw new NotJudged(`${path} has no title to name its event`);
		titles.set(doc.title, [...(titles.get(doc.title) ?? []), { path, line: lineOf(text, doc.title) }]);
	}
	for (const [title, at] of titles)
		if (at.length > 1) for (const { path, line } of at) x.at(path, line, `${title} is defined in ${at.map((a) => a.path).join(" and ")}`);
}

function placeWords(x) {
	const places = list(x.options, "words", PLACE_WORDS);
	const drawn = list(x.options, "suffixes", DRAWN_TEXT);
	for (const { path, doc, text } of x.docs("answer-schemas")) {
		for (const [name] of fields(doc)) {
			const parts = words(name);
			const word = parts.find((w) => places.includes(w));
			if (word) x.at(path, lineOf(text, name), `the field ${name} is named for a place or layout: ${word}`);
			else if (drawn.includes(parts.at(-1))) x.at(path, lineOf(text, name), `the field ${name} names drawn text: ${parts.at(-1)}`);
		}
	}
}

function unitNames(x) {
	const allowed = [...list(x.options, "units", UNITS), ...UNITLESS];
	for (const { path, doc, text } of x.docs("answer-schemas")) {
		for (const [name, schema] of fields(doc)) {
			const types = [schema?.type].flat();
			if (!types.includes("integer") && !types.includes("number")) continue;
			if (!allowed.includes(words(name).at(-1))) x.at(path, lineOf(text, name), `the numeric key ${name} names no unit`);
		}
	}
}

// What an answer of `old` held that `now` holds no more, or holds with another type.
function compare(sides, old, now, label, say, seen = new Set()) {
	const a = shape(sides.before, old);
	const b = shape(sides.files, now);
	if (seen.has(a.key)) return;
	seen.add(a.key);
	if (a.type !== undefined && a.type !== b.type) say(`${label || "the payload"} changed type from ${a.type} to ${b.type ?? "any"}`);
	for (const [name, child] of a.properties) {
		const next = b.properties.get(name);
		const at = label ? `${label}.${name}` : name;
		if (next) compare(sides, child, next, at, say, seen);
		else if (!(sides.window && shape(sides.before, child).deprecated)) say(`${at} was removed`);
	}
	if (a.items && b.items) compare(sides, a.items, b.items, `${label}[]`, say, seen);
	seen.delete(a.key);
}

// The schemas of one operation, by where they stand.
function schemas(files, file, doc, operation) {
	const out = new Map();
	const content = (node, what) => {
		for (const [media, body] of Object.entries(follow(files, file, doc, node ?? {}).node.content ?? {}))
			if (body?.schema !== undefined) out.set(`${what} ${media}`, body.schema);
	};
	content(operation.requestBody, "request");
	for (const [code, response] of Object.entries(operation.responses ?? {})) content(response, `answer ${code}`);
	for (const parameter of operation.parameters ?? []) {
		const p = follow(files, file, doc, parameter).node;
		out.set(`parameter ${p.name}`, p.schema ?? {});
	}
	return out;
}

function breaks(sides, path, at, old, now, say) {
	const root = (doc, node) => ({ file: doc === old ? path : at, doc, node });
	if (old.paths === undefined && old.components === undefined) return compare(sides, root(old, old), root(now, now), "", say);
	for (const [route, item] of Object.entries(old.paths ?? {})) {
		for (const method of METHODS.filter((m) => own(item, m))) {
			const name = `${method.toUpperCase()} ${route}`;
			const next = now.paths?.[route]?.[method];
			if (!next) {
				if (!(sides.window && item[method].deprecated === true)) say(`${name} was removed`);
				continue;
			}
			const after = schemas(sides.files, at, now, next);
			for (const [where, schema] of schemas(sides.before, path, old, item[method])) {
				if (after.has(where)) compare(sides, root(old, schema), root(now, after.get(where)), `${name} ${where}`, say);
				else say(`${name} ${where} was removed`);
			}
		}
	}
	for (const [name, schema] of Object.entries(old.components?.schemas ?? {})) {
		const next = now.components?.schemas?.[name];
		if (next !== undefined) compare(sides, root(old, schema), root(now, next), name, say);
	}
}

const number = (doc) => doc?.info?.["x-contract-number"] ?? doc?.["x-contract-number"] ?? 0;

// Breaks against the merge base. With owned readers the contract number must rise: of the whole contract for the
// API, of the schema's own file for an event, and a whole event family may go: no old version is kept. With
// independent readers only what was deprecated may go. An event family is the same one where its title is.
function compatibility(x, name, ownNumber) {
	const before = x.base(name, "contract-readers");
	const old = x.under(name, before).map((path) => ({ path, doc: parse(before, path) }));
	const now = x.under(name, x.files);
	if (!now.length && !old.length) throw new NotJudged(`no file of the place ${name} is there`);
	const [readers] = x.place("contract-readers");
	const mode = (files) => (Object.hasOwn(files, readers) ? files[readers].trim() : undefined);
	if (mode(x.files) !== "owned" && mode(x.files) !== "independent") return x.at(readers, 1, `${readers} does not say owned or independent`);
	// A change that turns independent readers into owned ones is still judged for the readers the base had.
	const owned = mode(x.files) === "owned" && mode(before) !== "independent";
	const docs = new Map(now.map((path) => [path, parse(x.files, path)]));
	const highest = (all) => Math.max(0, ...all.map(number));
	const raised = highest([...docs.values()]) > highest(old.map((o) => o.doc));
	for (const { path, doc } of old) {
		const titled = ownNumber && typeof doc?.title === "string" ? [...docs].find(([, d]) => d?.title === doc.title) : undefined;
		const [at, next] = docs.has(path) ? [path, docs.get(path)] : (titled ?? []);
		if (owned && (ownNumber ? next !== undefined && number(next) > number(doc) : raised)) continue;
		if (next === undefined) {
			if (owned ? !ownNumber : doc?.deprecated !== true) x.at(path, 1, `${path} was removed`);
			continue;
		}
		const said = new Set();
		breaks({ files: x.files, before, window: !owned }, path, at, doc, next, (message) => said.add(message));
		for (const message of said) x.at(path, 1, `${path}: ${message}`);
	}
}

function examplePins(x) {
	for (const { path, doc, text } of x.docs("consumer-pins")) {
		if (!/^[0-9a-f]{40}$/.test(doc?.commit)) x.at(path, lineOf(text, "commit"), `${path} pins no full commit`);
		const folder = typeof doc?.examples === "string" ? doc.examples.replace(/\/+$/, "") : "";
		if (!folder || !Object.keys(x.files).some((p) => p.startsWith(`${folder}/`)))
			x.at(path, lineOf(text, "examples"), `${path} holds no example`);
	}
}

// Whether a list of callers or of security schemes names somebody: [] and [{}] name nobody.
const names = (v) => Array.isArray(v) && v.length > 0 && v.every((e) => (typeof e === "string" ? e !== "" : isObject(e) && Object.keys(e).length > 0));

function routeCallers(x) {
	let operations = 0;
	for (const { path, doc, text } of x.docs("answer-schemas")) {
		for (const [route, item] of Object.entries(doc?.paths ?? {})) {
			for (const method of METHODS.filter((m) => own(item, m))) {
				operations++;
				const { security = doc.security, "x-callers": callers } = item[method];
				if (!names(security) && !names(callers)) x.at(path, lineOf(text, route), `${method.toUpperCase()} ${route} declares nobody who may call it`);
			}
		}
	}
	if (!operations) throw new NotJudged("no operation is declared");
}

// A heading of a released version, as git-cliff and Keep a Changelog write it.
const RELEASE = /^##[ \t]+\[?v?((\d+)\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?)/;

// The released versions of a changelog: each with its number, its major, the line of its heading and the lines below.
function releases(text) {
	const out = [];
	let open;
	let fence = "";
	text.split(/\r?\n/).forEach((l, i) => {
		// A line of a fenced block is text, never a heading.
		const mark = /^ {0,3}(`{3,}|~{3,})/.exec(l)?.[1];
		if (fence || mark) {
			const inside = fence && !mark?.startsWith(fence);
			fence = !fence ? mark : inside ? fence : "";
			open?.body.push(inside && l.trim() ? "code" : "");
		} else if (/^#{1,2}[ \t]/.test(l)) {
			const at = RELEASE.exec(l);
			open = at ? { version: at[1], major: Number(at[2]), line: i + 1, body: [] } : undefined;
			if (open) out.push(open);
		} else open?.body.push(l);
	});
	return out;
}

// Whether the section under this heading, however deep below the version, says something.
function says(body, heading) {
	let depth = 0;
	for (const l of body.join("\n").replace(/<!--[\s\S]*?-->/g, "").split("\n")) {
		const at = /^(#{3,6})[ \t]+(.*?)[ \t#]*$/.exec(l);
		if (at && at[2].toLowerCase() === heading.toLowerCase()) depth = at[1].length;
		else if (at && at[1].length <= depth) depth = 0;
		else if (!at && depth && l.trim()) return true;
	}
	return false;
}

function bumpNotes(x) {
	const [path] = x.place("changelog");
	const before = x.base("changelog");
	const heading = x.options?.heading ?? "What consumers change";
	if (typeof heading !== "string" || !heading.trim()) throw new NotJudged("the option heading is not a heading");
	if (!own(x.files, path)) throw new NotJudged(`${path} is not there`);
	const old = own(before, path) ? releases(before[path]) : [];
	// A pre-release is not the release of its major.
	const full = old.filter((r) => !r.version.includes("-"));
	if (!full.length) throw new NotJudged(`${path} has no released version at the merge base`);
	const had = new Set(old.map((r) => r.version));
	const highest = Math.max(...full.map((r) => r.major));
	for (const { version, major, line, body } of releases(x.files[path])) {
		if (had.has(version) || major <= highest || says(body, heading)) continue;
		x.at(path, line, `${version} raises the major and lists nothing under "${heading}"`);
	}
}

export const ENTRIES = {
	"event-envelope": eventEnvelope,
	"event-one-definition": eventOneDefinition,
	"place-words": placeWords,
	"unit-names": unitNames,
	"contract-break": (x) => compatibility(x, "answer-schemas", false),
	"event-break": (x) => compatibility(x, "event-schemas", true),
	"example-pins": examplePins,
	"route-callers": routeCallers,
	"supply-bumps-4": bumpNotes,
};

/**
 * input: {entries: [{entry, options?, places?, basePlaces?}], files: {path: text}, base?: {files}}.
 */
export function check(input) {
	input = openInput(input);
	const findings = [];
	const notJudged = [];
	for (const { entry, options, places, basePlaces } of input.entries) {
		if (!Object.hasOwn(ENTRIES, entry)) {
			notJudged.push({ entry, reason: "no such entry" });
			continue;
		}
		const found = [];
		try {
			ENTRIES[entry](context(input, entry, options, places, basePlaces, found));
			findings.push(...found);
		} catch (e) {
			// A file of a shape nobody foresaw costs its own entry, not the others' findings.
			notJudged.push({ entry, reason: e instanceof NotJudged ? e.message : `the input has an unexpected shape: ${e.message}` });
		}
	}
	return { findings, notJudged };
}
