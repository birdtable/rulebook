// The rulebook's checks of a project's structure: its folders, owners, lists and dependencies.
// check(input) reads nothing but input: the runner reads the files and fills `before` and each entry's `made`.
import { goModules } from "./go-mod.mjs";
import { NotJudged, openInput, renamed, scanned } from "./input.mjs";

// Rule data an option may replace. Where files lie is never a default: it is a place.
const DEFAULTS = {
	skipped: ["generated", "node_modules", "testdata", "vendor"],
	sources: [".go", ".js", ".jsx", ".svelte", ".ts", ".tsx", ".vue"],
	storied: [".jsx", ".svelte", ".tsx", ".vue"],
	forbidden: ["common", "helpers", "util"],
	frameworks: ["@angular/core", "@remix-run/react", "astro", "next", "nuxt", "svelte"],
	rowParts: ["check", "plant"],
	words: 6,
	placeholders: [],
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

const lines = (text) => text.split("\n").map((l) => l.trim()).filter((l) => l && !l.startsWith("#"));
function glob(pattern) {
	const body = pattern
		.split(/(\*\*\/|\*\*|\*)/)
		.map((p) => (p === "**/" ? "(?:.*/)?" : p === "**" ? ".*" : p === "*" ? "[^/]*" : p.replace(/[.+?^${}()|[\]\\]/g, "\\$&")))
		.join("");
	return new RegExp(`^${body}$`);
}

const list = (v) => [v].flat();
// A list a place or an option fills. An empty one would judge nothing.
const filledList = (x, name) => some(list(x.set[name]), `the list ${name}`);

// The manifests that are there. The list may be a shipped one naming every kind, so one that is there is
// enough: the others are said, and one the merge base holds and the change takes away is not judged.
function manifests(x) {
	const all = filledList(x, "manifests");
	const held = all.filter((m) => own(x.files, m));
	if (!held.length) throw new NotJudged(`${all.join(", ")} is not there: no manifest to read`);
	for (const m of all.filter((m) => !own(x.files, m))) {
		if (own(x.before ?? {}, m)) x.skip(`${m} is not there and is at the merge base`);
		else x.note(`${m} is not there`);
	}
	return held;
}
const dirname = (p) => (p.includes("/") ? p.slice(0, p.lastIndexOf("/")) : "");
const skipped = (x, p) => dirname(p).split("/").some((part) => x.set.skipped.includes(part));
const kept = (x, files) => Object.keys(files).filter((p) => !skipped(x, p)).sort();
const source = (x, p) => x.set.sources.some((e) => p.endsWith(e));

const isTest = (p) => /(_test|\.test|\.spec)\.[a-z]+$/.test(p);

function base(x) {
	if (x.before === undefined) throw new NotJudged("there is no merge base");
	return x.before;
}

// A pattern that matches none of the paths judges nothing.
function unmatched(x, patterns, paths, what) {
	for (const pattern of patterns) {
		const r = glob(pattern);
		if (!paths.some((p) => r.test(p))) x.skip(`the ${what} ${pattern} matches nothing`);
	}
}

// Every folder above a source file, each with the first such file.
function folders(x, files) {
	const out = new Map();
	for (const p of kept(x, files).filter((p) => source(x, p))) {
		const parts = dirname(p).split("/").filter(Boolean);
		parts.forEach((_, i) => {
			const folder = parts.slice(0, i + 1).join("/");
			if (!out.has(folder)) out.set(folder, p);
		});
	}
	return out;
}

// Whether text names folder as a whole: parts/a is not named by parts/ab.
const names = (text, folder) => new RegExp(`(?<![\\w.-])${folder.replace(/[.+*?^${}()|[\]\\]/g, "\\$&")}(?![\\w-]|[./]\\w)`).test(text);

// The names a manifest requires.
export function required(files, path) {
	if (!path.endsWith("go.mod")) return Object.keys(json(files, path).dependencies ?? {});
	return goModules(read(files, path));
}

// A source file that the settings at the merge base read and these pass over, or a folder whose name they
// forbade and these do not, is not judged.
function loosened(x, forbids = true) {
	if (x.had === null || x.was === null) return x.skip("the settings at the merge base can't be read");
	if (x.had === undefined && x.was === undefined) return;
	const old = { ...DEFAULTS, ...x.was };
	const read = (set, p) => set.sources.some((e) => p.endsWith(e)) && !dirname(p).split("/").some((part) => set.skipped.includes(part));
	const passed = Object.keys(x.files).sort().find((p) => read(old, p) && !read(x.set, p));
	if (passed) x.skip(`${passed} is passed over now and was not by the settings at the merge base`);
	const folderNames = new Set([...folders(x, x.files).keys()].map((folder) => folder.split("/").at(-1)));
	for (const name of forbids ? old.forbidden : []) {
		if (!x.set.forbidden.includes(name) && folderNames.has(name)) x.skip(`forbidden names ${name} no more, and a folder bears it`);
	}
}

// wordList finds a word of the file at the place `listed` in the files the place `where` takes.
function wordList(listed, where, message, home) {
	return (x) => {
		x.moved(listed, where, ...(home ? [home] : []));
		const names = some(lines(read(x.files, x.set[listed])), x.set[listed]);
		const word = new RegExp(`(?<![A-Za-z0-9])(?:${names.map((n) => n.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("|")})(?![A-Za-z0-9])`, "i");
		const patterns = list(x.set[where]);
		const like = patterns.map(glob);
		const paths = scanned(x.tree).filter((p) => p !== x.set[listed] && p !== (home && x.set[home]) && !isTest(p) && !skipped(x, p));
		unmatched(x, patterns, paths, `${where} place`);
		for (const path of some(paths.filter((p) => like.some((r) => r.test(p))), `the ${where} place`)) {
			read(x.files, path).split("\n").forEach((line, i) => {
				const hit = word.exec(line);
				if (hit) x.found({ path, line: i + 1, message: `${message}: ${hit[0]}` });
			});
		}
	};
}

// The patterns of a Go file's go:embed lines.
const embedded = (text) =>
	[...text.matchAll(/^[ \t]*\/\/go:embed[ \t]+(.+)$/gm)].flatMap((line) => (line[1].match(/"[^"]*"|`[^`]*`|\S+/g) ?? []).map((p) => p.replace(/^["`]|["`]$/g, "")));

// Whether one of two folders holds the other, or they are the same ("" is the root).
const overlap = (a, b) => a === "" || b === "" || `${a}/`.startsWith(`${b}/`) || `${b}/`.startsWith(`${a}/`);

// Markup, a template or interpolation opener, and a placeholder in braces.
const LOGIC = /<\/?[A-Za-z][\w:-]*(?:\s[^<>]*)?\/?>|<!--|<%|\{\{|\{%|\$\{|\{[A-Za-z_][\w.-]*\}/;

// Every string of a value, its keys among them.
function* strings(value) {
	if (typeof value === "string") yield value;
	else if (value !== null && typeof value === "object") {
		for (const [key, held] of Object.entries(value)) {
			if (!Array.isArray(value)) yield key;
			yield* strings(held);
		}
	}
}

// The object schemas of a JSON Schema that let a property through which they do not name, each by its pointer.
function open(schema, at = "#") {
	if (schema === null || typeof schema !== "object") return [];
	const shaped = [schema.type].flat().includes("object") || schema.properties !== undefined || schema.patternProperties !== undefined;
	const out = shaped && schema.additionalProperties !== false && schema.unevaluatedProperties !== false ? [at] : [];
	for (const key of ["properties", "patternProperties", "$defs", "definitions"]) {
		for (const [name, held] of Object.entries(schema[key] ?? {})) out.push(...open(held, `${at}/${key}/${name}`));
	}
	for (const key of ["items", "prefixItems", "anyOf", "oneOf", "additionalProperties"]) {
		for (const [i, held] of list(schema[key] ?? []).entries()) out.push(...open(held, `${at}/${key}/${i}`));
	}
	return out;
}

export const ENTRIES = {
	"store-schemas-1": (x) => {
		x.moved("dataFiles", "dataSchemas");
		const table = x.set.dataSchemas;
		const rows = Object.entries(json(x.files, table));
		if (!rows.every(([, schema]) => typeof schema === "string")) throw new NotJudged(`${table} is not a table of pattern to schema`);
		const patterns = filledList(x, "dataFiles");
		const like = patterns.map(glob);
		const schemaFiles = new Set(rows.map(([, schema]) => schema));
		const paths = Object.keys(x.files).filter((p) => !skipped(x, p) && p !== table && !schemaFiles.has(p)).sort();
		unmatched(x, patterns, paths, "dataFiles place");
		// An empty one would split every string and so hide all of it.
		const declared = x.set.placeholders.filter((name) => name !== "");
		const judged = new Set();
		for (const path of some(paths.filter((p) => like.some((r) => r.test(p))), "the dataFiles place")) {
			const schemas = rows.filter(([pattern]) => glob(pattern).test(path)).map(([, schema]) => schema);
			if (!schemas.length) x.at(path, "", `${path} has no schema in ${table}`);
			for (const schema of schemas.filter((s) => !judged.has(s))) {
				judged.add(schema);
				if (!own(x.files, schema)) {
					x.at(table, schema, `the schema ${schema} is not there`);
					continue;
				}
				try {
					for (const at of open(json(x.files, schema))) x.at(schema, "", `${schema} does not set additionalProperties: false at ${at}`);
				} catch (error) {
					if (!(error instanceof NotJudged)) throw error;
					x.skip(error.message);
				}
			}
			let text;
			let values;
			try {
				text = read(x.files, path);
				values = path.endsWith(".jsonl") ? lines(text).map((l) => JSON.parse(l)) : [JSON.parse(text)];
			} catch (error) {
				x.skip(error instanceof NotJudged ? error.message : `${path} is not JSON`);
				continue;
			}
			for (const value of values) {
				for (const string of strings(value)) {
					const hit = LOGIC.exec(declared.reduce((rest, name) => rest.split(name).join(" "), string));
					if (hit) x.at(path, JSON.stringify(string).slice(1, -1), `a data file holds no markup, logic or undeclared placeholder: ${hit[0]}`);
				}
			}
		}
	},
	// An "all:" pattern takes the dot and underscore files too, so over a page folder that keeps a placeholder of
	// that kind in the tree it compiles with no built page.
	"daemon-lifecycle-4": (x) => {
		const pages = some(list(x.set["embedded-pages"]), "embedded-pages").map((p) => p.replace(/\/+$/, ""));
		const tracked = Object.keys(x.files);
		const covered = new Set();
		const red = (folder, file) => x.at(file, "", `${folder} compiles without a page: it holds ${file}`);
		let read = 0;
		for (const path of kept(x, x.files).filter((p) => p.endsWith(".go"))) {
			let text;
			try {
				text = x.files[path];
			} catch (error) {
				if (!(error instanceof NotJudged)) throw error;
				x.skip(error.message);
				continue;
			}
			read++;
			for (const pattern of embedded(text)) {
				const all = pattern.startsWith("all:");
				const parts = [dirname(path), ...(all ? pattern.slice(4) : pattern).split("/")].filter(Boolean);
				const wild = parts.findIndex((part) => /[*?[]/.test(part));
				const target = parts.slice(0, wild < 0 ? parts.length : wild).join("/");
				const named = parts.join("/").replace(/\[[^\]]*\]|[.+^${}()|\\]|\*|\?/g, (m) => (m.length > 1 ? m : m === "*" ? "[^/]*" : m === "?" ? "[^/]" : `\\${m}`));
				const taken = new RegExp(`^${named}$`);
				// The pattern names the folder or one above it, or matches a tracked file in it, or a folder on its way.
				const covers = (page) =>
					(wild < 0 && (target === "" || `${page}/`.startsWith(`${target}/`))) ||
					tracked.some((p) => p.startsWith(`${page}/`) && taken.test(p.split("/").slice(0, parts.length).join("/")));
				for (const page of pages.filter((page) => overlap(page, target))) {
					if (covers(page)) covered.add(page);
					if (!all) {
						// A file the pattern matches itself is taken whatever its name.
						for (const file of tracked.filter((p) => p.startsWith(`${page}/`) && /^[._]/.test(p.split("/").at(-1)) && taken.test(p))) red(page, file);
						continue;
					}
					if (wild >= 0) {
						x.skip(`${path}: an all: pattern with a wildcard over ${page} is not followed: name the folder in it`);
						continue;
					}
					const folder = `${page}/`.startsWith(`${target}/`) ? page : target;
					const held = tracked.filter((p) => p.startsWith(`${folder}/`) && /^[._]/.test(p.split("/").at(-1)));
					for (const file of held) red(folder, file);
				}
			}
		}
		if (!read) throw new NotJudged("no Go file was read");
		for (const page of pages.filter((page) => !covered.has(page))) x.skip(`place embedded-pages names ${page}, which no go:embed line covers`);
	},
	"arch-decisions-2": (x) => {
		x.moved("manifests", "modules", "records", "generatedFiles");
		const old = base(x);
		loosened(x);
		const like = list(x.set.modules).map(glob);
		const had = folders(x, old);
		unmatched(x, list(x.set.modules), [...had.keys(), ...folders(x, x.files).keys()], "modules place");
		const generated = new Set(x.filled("generatedFiles") ? json(x.files, x.set.generatedFiles) : []);
		const written = Object.fromEntries(Object.keys(x.files).filter((p) => !isTest(p) && !generated.has(p)).map((p) => [p, true]));
		const fresh = [...folders(x, written)].filter(([f]) => like.some((r) => r.test(f)) && !had.has(f));
		for (const m of manifests(x)) {
			if (!own(old, m)) {
				x.skip(`${m} is not at the merge base, so its new dependencies are not judged`);
				continue;
			}
			const was = new Set(required(old, m));
			for (const name of required(x.files, m)) if (!was.has(name)) fresh.push([name, m]);
		}
		const records = x.set.records;
		const named = Object.keys(x.files).some((p) => p.startsWith(records) && x.files[p] !== old[p] && /^status:\s*ruled\b/im.test(x.files[p]));
		if (!named) for (const [what, at] of fresh) x.at(at, "", `${what} is new and no ruled record is named`);
	},
	"go-layout-1": (x) => {
		for (const p of some(kept(x, x.files).filter((p) => p.endsWith(".go")), "the tree")) {
			if (p.startsWith("pkg/")) x.at(p, "", "there is no pkg/ folder: programs live under cmd/, everything else under internal/");
		}
	},
	"arch-layers-12": (x) => {
		const owners = Object.entries(json(x.files, x.set.owners)).map(([pattern, owner]) => [glob(pattern), owner]);
		const held = new Map();
		unmatched(x, Object.keys(json(x.files, x.set.owners)), Object.keys(x.files), "owners pattern");
		for (const p of some(kept(x, x.files).filter((p) => source(x, p)), "the tree")) {
			const by = [...new Set(owners.filter(([r]) => r.test(p)).map(([, o]) => o))];
			if (by.length !== 1) x.at(p, "", by.length ? `${p} has ${by.length} owners` : `${p} has no owner`);
			else held.set(by[0], [...(held.get(by[0]) ?? []), p]);
		}
		// With one owner for the whole tree, the module rules have nothing to split.
		for (const [owner, files] of held) {
			const test = files.some((p) => /(_test|\.test|\.spec)\.[a-z]+$/.test(p));
			if (!test) x.at(files[0], "", `${owner} has no test`);
			const drawn = files.some((p) => x.set.storied.some((e) => p.endsWith(e)));
			if (drawn && !files.some((p) => p.includes(".stories."))) x.at(files[0], "", `${owner} has no story`);
		}
	},
	"arch-shared-1": (x) => {
		const named = json(x.files, x.set.shared);
		const modules = some(named.modules ?? [], x.set.shared);
		const lanes = new Map();
		for (const m of modules) lanes.set(m.module, (lanes.get(m.module) ?? new Set()).add(m.owner));
		for (const [module, by] of lanes) if (by.size > 1) x.at(x.set.shared, module, `${module} has ${by.size} owner lanes`);
		if (typeof named.own !== "string" || !named.own) throw new NotJudged(`${x.set.shared} does not say which module paths are the project's own`);
		for (const m of manifests(x)) {
			for (const name of required(x.files, m)) {
				if (name.startsWith(named.own) && !lanes.has(name)) x.at(m, name, `${name} is shared and is not in the named set`);
			}
		}
	},
	"arch-structure-1": (x) => {
		x.moved("doors");
		const had = folders(x, base(x));
		loosened(x);
		some(kept(x, x.files).filter((p) => source(x, p)), "the tree");
		const now = folders(x, x.files);
		for (const [folder, at] of now) {
			if (x.set.forbidden.includes(folder.split("/").at(-1))) x.at(at, "", `${folder} is a package named for no one thing`);
		}
		const fresh = [...now.keys()].filter((f) => !had.has(f));
		if (!fresh.length) return;
		const doors = some(json(x.files, x.set.doors), x.set.doors);
		const { path, text: message } = x.made.message ?? {};
		if (typeof message !== "string") throw new NotJudged("message was not made in this run");
		const named = [...message.matchAll(/^Door:\s*(.+?)\s*$/gm)].some((m) => doors.includes(m[1]));
		if (!named) x.at(path, "", `${fresh[0]} is new and the change names no door`);
	},
	"arch-structure-2": (x) => {
		x.moved("parts", "registries", "catalogue");
		const old = base(x);
		const rows = (text) => lines(text).map((l) => JSON.parse(l));
		if (x.filled("registries")) {
			const rowParts = filledList(x, "rowParts");
			if (x.was === null) x.skip("the settings at the merge base can't be read");
			else if (x.had !== undefined || x.was !== undefined) {
				for (const part of list(x.was?.rowParts ?? DEFAULTS.rowParts)) if (!rowParts.includes(part)) x.skip(`rowParts names ${part} no more`);
			}
			for (const path of filledList(x, "registries")) {
				const was = new Set(rows(old[path] ?? "").map((r) => r.id));
				for (const row of rows(read(x.files, path)).filter((r) => !was.has(r.id))) {
					for (const part of x.set.rowParts) {
						const at = row[part];
						const there = at && Object.keys(x.files).some((p) => p === at || p.startsWith(`${at}/`));
						if (!there) x.at(path, row.id, `${row.id} arrived without its ${part}`);
					}
				}
			}
		} else x.skip("the place registries is not filled");
		if (x.filled("parts")) {
			const like = filledList(x, "parts").map(glob);
			loosened(x, false);
			const had = folders(x, old);
			unmatched(x, list(x.set.parts), [...folders(x, x.files).keys()], "parts place");
			for (const [folder, at] of folders(x, x.files)) {
				if (had.has(folder) || !like.some((r) => r.test(folder))) continue;
				if (!names(read(x.files, x.set.catalogue), folder)) x.at(at, "", `${folder} arrived without its catalogue row`);
				if (!Object.keys(x.files).some((p) => p.startsWith(`${folder}/`) && /example|\.stories\./.test(p.slice(p.lastIndexOf("/") + 1)))) x.at(at, "", `${folder} arrived without its example`);
			}
		} else x.skip("the place parts is not filled");
	},
	"arch-structure-4": (x) => {
		const at = x.set.parameters;
		const project = json(x.files, at);
		if (!project.kind || !project.framework) return x.at(at, "", "the project declares no kind or no framework");
		const stack = json(x.files, x.set.stack)[project.kind];
		if (!stack) throw new NotJudged(`${x.set.stack} has no list for a ${project.kind}`);
		const allowed = new Set([...stack, ...(project.exceptions ?? [])]);
		for (const m of manifests(x)) {
			for (const name of required(x.files, m)) {
				if (x.set.frameworks.includes(name) && name !== project.framework) x.at(m, `"${name}"`, `${name} is a second framework beside ${project.framework}`);
				else if (!allowed.has(name)) x.at(m, `"${name}"`, `${name} is outside the stack of a ${project.kind}`);
			}
		}
	},
	"arch-structure-6": (x) => {
		const template = json(x.files, x.set.template);
		const places = Object.entries(template.places ?? {});
		if (!template.required?.length && !places.length) throw new NotJudged(`${x.set.template} holds nothing to judge`);
		const tree = kept(x, x.files);
		for (const folder of template.required ?? []) {
			if (!tree.some((p) => p.startsWith(`${folder}/`))) x.at(x.set.template, folder, `${folder} is required by the template and is not there`);
		}
		for (const [place, names] of places) {
			if (!Array.isArray(names)) throw new NotJudged(`${x.set.template}: the place ${place} holds no list of names`);
			const seen = new Set();
			const under = tree.filter((p) => p.startsWith(`${place}/`));
			if (!under.length) x.skip(`${x.set.template}: the place ${place} matches nothing`);
			for (const p of under) {
				const [name, ...rest] = p.slice(place.length + 1).split("/");
				if (!rest.length || names.includes(name) || seen.has(name)) continue;
				seen.add(name);
				x.at(p, "", `${place}/${name} is not in the template`);
			}
		}
	},
	"arch-structure-9": (x) => {
		x.moved("lists");
		for (const { file, folder, generated } of some(json(x.files, x.set.lists), x.set.lists)) {
			const entries = lines(read(x.files, file));
			if (!generated) {
				const was = new Set(lines(base(x)[file] ?? ""));
				if (!own(x.before, file)) x.skip(`${file} is not at the merge base, so it is not compared`);
				else if (entries.some((e) => !was.has(e))) x.at(file, "", `${file} is written by hand; add a file to ${folder}`);
				continue;
			}
			const held = new Set(Object.keys(x.files).filter((p) => p.startsWith(`${folder}/`)).map((p) => p.slice(folder.length + 1)));
			if (!held.size && !entries.length) x.skip(`${folder} holds no file, so ${file} lists nothing to compare`);
			if (new Set(entries).size !== entries.length || entries.length !== held.size || !entries.every((e) => held.has(e))) x.at(file, "", `${file} is written by hand; add a file to ${folder}`);
		}
	},
	// A provider's list of its readers' names, against what it ships.
	"service-contract-18": wordList("readerNames", "shipped", "a provider names no reader in what it ships"),
	"arch-ports-2": wordList("foreignNames", "shipped", "shipped source names no managed program and no provider's word"),
	"arch-ports-17": wordList("platformWords", "fakes", "the fake of the ports holds no word of one platform"),
	"arch-shared-2": wordList("productWords", "sharedSources", "a shared module holds no product word"),
	"web-content-7": wordList("brandNames", "brandedSources", "a brand literal is written once, in the brand config", "brandConfig"),
	"sst-constructs-2": wordList("programNames", "infraSources", "the program name is written in one place of the infrastructure code", "programNameHome"),
	"arch-shared-10": (x) => {
		x.moved("sharedParts", "listing");
		const listing = read(x.files, x.set.listing).split("\n");
		const like = list(x.set.sharedParts).map(glob);
		const found = new Set();
		for (const path of kept(x, x.files)) {
			const folder = dirname(path);
			if (folder && like.some((r) => r.test(folder))) found.add(folder);
		}
		for (const folder of some([...found].sort(), "the shared parts")) {
			const readme = `${folder}/README.md`;
			if (!own(x.files, readme) || !x.files[readme]?.trim()) x.at(readme, "", `${folder} is shared and has no README naming its purpose and owner`);
			const name = folder.split("/").at(-1);
			const word = new RegExp(`(?<![\\w-])${name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(?![\\w-])`);
			if (!listing.some((line) => word.test(line))) x.at(x.set.listing, "", `${folder} is shared and has no line in the listing`);
		}
	},
	"go-concurrency-6": (x) => {
		x.moved("raceRuns");
		const tree = kept(x, x.files).filter((p) => p.endsWith(".go"));
		const folder = (p) => p.slice(0, p.lastIndexOf("/") + 1);
		const started = new Map();
		for (const p of tree) {
			if (!p.endsWith("_test.go") && /^\s*go\s+(func\b|[\w.]+\()/m.test(x.files[p] ?? "")) started.set(folder(p), p);
		}
		if (!started.size) return x.skip("no package starts a goroutine");
		for (const [at, path] of started) {
			const checked = tree.some((p) => p.endsWith("_test.go") && folder(p) === at && x.files[p]?.includes("goleak."));
			if (!checked) x.at(path, "", `the package ${at || "."} starts a goroutine and no test of it checks for leaks`);
		}
		const runs = list(x.set.raceRuns).map(glob);
		const files = some(Object.keys(x.files).filter((p) => runs.some((r) => r.test(p))), "the raceRuns place");
		if (!files.some((p) => /(^|\s)-race\b/.test(x.files[p] ?? ""))) x.at(files[0], "", "goroutines are started and no race run is there");
	},
	"arch-ports-16": (x) => {
		x.moved("slots", "entryPoints");
		const slots = list(x.set.slots).map(glob);
		const entries = list(x.set.entryPoints).map(glob);
		const tree = kept(x, x.files).filter((p) => p.endsWith(".go") && !isTest(p));
		const folder = (p) => p.slice(0, p.lastIndexOf("/"));
		const names = some([...new Set(tree.filter((p) => slots.some((r) => r.test(folder(p)))).map((p) => folder(p).split("/").at(-1)))], "the slot packages");
		const call = new RegExp(`(?<![\\w.])(?:${names.map((n) => n.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("|")})\\.Register\\(`);
		for (const path of tree) {
			if (entries.some((r) => r.test(path))) continue;
			read(x.files, path).split("\n").forEach((line, i) => {
				if (call.test(line.replace(/\/\/.*/, ""))) x.found({ path, line: i + 1, message: "only the entry point registers an implementation" });
			});
		}
	},
	"arch-shared-14": (x) => {
		const at = x.set.ownerFile;
		const file = json(x.files, at);
		for (const key of ["owner", "home", "version", "ask", "response"]) {
			if (typeof file?.[key] !== "string" || !file[key].trim()) x.at(at, "", `the shared source names no ${key}`);
		}
	},
	"supply-intake-2": (x) => {
		x.moved("binaries", "closures");
		const closures = json(x.files, x.set.closures);
		const like = list(x.set.binaries).map(glob);
		const found = new Set();
		for (const path of kept(x, x.files)) {
			const folder = dirname(path);
			if (folder && like.some((r) => r.test(folder))) found.add(folder);
		}
		for (const folder of some([...found].sort(), "the binaries")) {
			const allow = own(closures, folder) ? closures[folder] : undefined;
			if (typeof allow !== "string" || !own(x.files, allow)) x.at(x.set.closures, folder, `${folder} has no allow list of what it may link`);
			else if (!x.files[allow]?.split("\n").some((l) => l.trim() && !l.trim().startsWith("#"))) x.at(allow, "", `${allow} is empty`);
		}
	},
	"arch-structure-10": (x) => {
		let rows = 0;
		const generated = new Set(json(x.files, x.set.generatedFiles));
		for (const table of list(x.set.tables)) {
			const all = json(x.files, table);
			if (!Array.isArray(all)) throw new NotJudged(`${table} is not a list of rows`);
			for (const row of all.filter((r) => r.package)) {
				if (generated.has(table)) { rows++; continue; }
				rows++;
				const prose = Object.entries(row).some(([k, v]) => k !== "package" && typeof v === "string" && v.trim().split(/\s+/).length > x.set.words);
				const doc = `${row.package}/doc.go`;
				if (prose) x.at(own(x.files, doc) ? doc : table, "", `${table} keeps a fact about ${row.package} that belongs in its folder`);
			}
		}
		if (!rows) throw new NotJudged("no table holds a row per package");
	},
};

function context(input, options, places, made, found, unjudged, notes, entry, had, was) {
	// A place the program has not filled leaves the entry unjudged.
	const set = new Proxy({ ...DEFAULTS, ...options, ...places }, {
		get(all, key) {
			if (all[key] === undefined) throw new NotJudged(`the place ${String(key)} is not filled`);
			const like = DEFAULTS[key];
			if (like !== undefined && (Array.isArray(like) ? !Array.isArray(all[key]) : typeof all[key] !== typeof like)) {
				throw new NotJudged(`the option ${String(key)} is not a ${Array.isArray(like) ? "list" : typeof like}`);
			}
			return all[key];
		},
	});
	return {
		set,
		files: input.files,
		tree: input,
		before: input.before,
		made: made ?? {},
		had,
		was,
		filled: (name) => places?.[name] !== undefined,
		skip: (reason) => unjudged.push({ entry, reason }),
		// Places the settings at the merge base name and these do not, or settings there that can't be read.
		moved(...keys) {
			const whys = keys.map((key) => renamed(had, key, { ...options, ...places }[key])).filter(Boolean);
			for (const reason of new Set(whys)) unjudged.push({ entry, reason });
		},
		// A line that is no finding.
		note: (message) => notes.push({ entry, message }),
		found: (finding) => found.push({ entry, ...finding }),
		at(path, needle, message) {
			const line = needle && own(input.files, path) ? lineOf(input.files[path], needle) : 1;
			found.push({ entry, path, line, message });
		},
	};
}

// The files a manifest of path and hash names, against their bytes.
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
		try {
			ENTRIES[entry](context(input, options, places, made, found, notJudged, notes, entry, basePlaces, baseOptions));
			findings.push(...found);
		} catch (e) {
			// One entry's broken file does not take the others' findings with it.
			notJudged.push({ entry, reason: e instanceof NotJudged ? e.message : `its files are not in the form it reads (${e.message})` });
		}
	}
	return { findings, notJudged, ...(notes.length ? { notes } : {}) };
}
