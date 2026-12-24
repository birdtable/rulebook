// The rulebook's checks of a project's structure: its folders, owners, lists and dependencies.
// check(input) reads nothing but input: the runner reads the files and fills `before` and each entry's `made`.
import { NotJudged, openInput } from "./input.mjs";

// Rule data an option may replace. Where files lie is never a default: it is a place.
const DEFAULTS = {
	skipped: ["generated", "node_modules", "testdata", "vendor"],
	sources: [".go", ".js", ".jsx", ".svelte", ".ts", ".tsx", ".vue"],
	storied: [".jsx", ".svelte", ".tsx", ".vue"],
	forbidden: ["common", "helpers", "util"],
	frameworks: ["@angular/core", "@remix-run/react", "astro", "next", "nuxt", "svelte"],
	rowParts: ["check", "plant"],
	fanIn: 2,
	words: 6,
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
const dirname = (p) => (p.includes("/") ? p.slice(0, p.lastIndexOf("/")) : "");
const skipped = (x, p) => dirname(p).split("/").some((part) => x.set.skipped.includes(part));
const kept = (x, files) => Object.keys(files).filter((p) => !skipped(x, p)).sort();
const source = (x, p) => x.set.sources.some((e) => p.endsWith(e));

const isTest = (p) => /(_test|\.test|\.spec)\.[a-z]+$/.test(p);

function base(x) {
	if (x.before === undefined) throw new NotJudged("there is no merge base");
	return x.before;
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
function required(files, path) {
	if (!path.endsWith("go.mod")) return Object.keys(json(files, path).dependencies ?? {});
	const out = [];
	let block = false;
	for (const line of read(files, path).split("\n").map((l) => l.trim())) {
		if (line === ")") block = false;
		else if (/^require \($/.test(line)) block = true;
		else {
			const found = block ? /^(\S+)\s+v\S+/.exec(line) : /^require\s+(\S+)\s+v\S+/.exec(line);
			if (found && !line.endsWith("// indirect")) out.push(found[1]);
		}
	}
	return out;
}

// The patterns of a Go file's go:embed lines.
const embedded = (text) =>
	[...text.matchAll(/^[ \t]*\/\/go:embed[ \t]+(.+)$/gm)].flatMap((line) => (line[1].match(/"[^"]*"|`[^`]*`|\S+/g) ?? []).map((p) => p.replace(/^["`]|["`]$/g, "")));

// Whether one of two folders holds the other, or they are the same ("" is the root).
const overlap = (a, b) => a === "" || b === "" || `${a}/`.startsWith(`${b}/`) || `${b}/`.startsWith(`${a}/`);

// The paths each file imports, from the report the project's boundary tool made.
function reported(x) {
	const { text } = x.made.boundaries ?? {};
	if (text === undefined) return undefined;
	try {
		const { files } = JSON.parse(text);
		if (files && typeof files === "object") return files;
	} catch {
		return undefined;
	}
	return undefined;
}

export const ENTRIES = {
	// A shared package has its consumers, a named owner and its line in the listing.
	"arch-shared-10": (x) => {
		const like = list(x.set["shared-packages"]).map(glob);
		const all = folders(x, x.files);
		const shared = [...all].filter(([folder]) => like.some((r) => r.test(folder)));
		if (!shared.length) throw new NotJudged("no folder matches the place shared-packages");
		let owners;
		if (x.filled("owners")) owners = Object.keys(json(x.files, x.set.owners)).map(glob);
		else x.skip("the place owners is not filled: no owner is asked for");
		let listing;
		if (x.filled("catalogue")) listing = read(x.files, x.set.catalogue);
		else x.skip("the place catalogue is not filled: no line in a listing is asked for");

		const imports = reported(x);
		let users;
		if (!x.filled("consumers")) x.skip("the place consumers is not filled: no consumer is counted");
		else if (!imports) x.skip("there is no import report that can be read: no consumer is counted");
		else {
			const kinds = list(x.set.consumers).map(glob);
			users = [...all.keys()].filter((folder) => kinds.some((r) => r.test(folder)));
			if (!users.length) x.skip("no folder matches the place consumers: no consumer is counted");
		}
		const exempt = x.filled("shared-exempt") ? list(x.set["shared-exempt"]).map(glob) : [];

		for (const [folder, first] of shared) {
			const inside = (p) => p.startsWith(`${folder}/`);
			if (owners && !kept(x, x.files).some((p) => inside(p) && owners.some((r) => r.test(p)))) x.at(first, "", `${folder} is shared and has no owner`);
			if (listing !== undefined && !names(listing, folder)) x.at(first, "", `${folder} is shared and has no line in the listing`);
			if (!users?.length || exempt.some((r) => r.test(folder))) continue;
			const by = new Set();
			let unseen;
			for (const p of kept(x, x.files).filter((p) => source(x, p) && !isTest(p) && !inside(p))) {
				const user = users.find((u) => p.startsWith(`${u}/`));
				if (user === undefined) continue;
				if (!own(imports, p)) unseen ??= [user, p];
				else if (list(imports[p]).some((to) => to === folder || inside(String(to)))) by.add(user);
			}
			if (by.size >= x.set.fanIn) continue;
			if (unseen && !by.has(unseen[0])) x.skip(`${folder}: the import report does not cover ${unseen[1]}, so its consumers cannot be counted`);
			else x.at(first, "", `${folder} is shared and has ${by.size} ${by.size === 1 ? "consumer" : "consumers"}`);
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
				for (const page of pages.filter((page) => overlap(page, target))) {
					covered.add(page);
					if (!all) {
						// A file the pattern matches itself is taken whatever its name.
						const named = parts.join("/").replace(/\[[^\]]*\]|[.+^${}()|\\]|\*|\?/g, (m) => (m.length > 1 ? m : m === "*" ? "[^/]*" : m === "?" ? "[^/]" : `\\${m}`));
						const taken = new RegExp(`^${named}$`);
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
		const old = base(x);
		const like = list(x.set.modules).map(glob);
		const had = folders(x, old);
		const generated = new Set(x.filled("generatedFiles") ? json(x.files, x.set.generatedFiles) : []);
		const written = Object.fromEntries(Object.keys(x.files).filter((p) => !isTest(p) && !generated.has(p)).map((p) => [p, true]));
		const fresh = [...folders(x, written)].filter(([f]) => like.some((r) => r.test(f)) && !had.has(f));
		for (const m of list(x.set.manifests)) {
			if (!own(x.files, m) || !own(old, m)) continue;
			const was = new Set(required(old, m));
			for (const name of required(x.files, m)) if (!was.has(name)) fresh.push([name, m]);
		}
		const records = x.set.records;
		const named = Object.keys(x.files).some((p) => p.startsWith(records) && x.files[p] !== old[p] && /^status:\s*ruled\b/im.test(x.files[p]));
		if (!named) for (const [what, at] of fresh) x.at(at, "", `${what} is new and no ruled record is named`);
	},
	"arch-layers-12": (x) => {
		const owners = Object.entries(json(x.files, x.set.owners)).map(([pattern, owner]) => [glob(pattern), owner]);
		const held = new Map();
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
		if (!named.own) throw new NotJudged(`${x.set.shared} does not say which module paths are the project's own`);
		for (const m of list(x.set.manifests)) {
			for (const name of required(x.files, m)) {
				if (name.startsWith(named.own) && !lanes.has(name)) x.at(m, name, `${name} is shared and is not in the named set`);
			}
		}
	},
	"arch-structure-1": (x) => {
		const had = folders(x, base(x));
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
		const old = base(x);
		const rows = (text) => lines(text).map((l) => JSON.parse(l));
		if (x.filled("registries")) {
			for (const path of list(x.set.registries)) {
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
			const like = list(x.set.parts).map(glob);
			const had = folders(x, old);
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
		for (const m of list(x.set.manifests)) {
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
			const seen = new Set();
			for (const p of tree.filter((p) => p.startsWith(`${place}/`))) {
				const [name, ...rest] = p.slice(place.length + 1).split("/");
				if (!rest.length || names.includes(name) || seen.has(name)) continue;
				seen.add(name);
				x.at(p, "", `${place}/${name} is not in the template`);
			}
		}
	},
	"arch-structure-9": (x) => {
		for (const { file, folder, generated } of some(json(x.files, x.set.lists), x.set.lists)) {
			const entries = lines(read(x.files, file));
			if (!generated) {
				const was = new Set(lines(base(x)[file] ?? ""));
				if (own(x.before, file) && entries.some((e) => !was.has(e))) x.at(file, "", `${file} is written by hand; add a file to ${folder}`);
				continue;
			}
			const held = new Set(Object.keys(x.files).filter((p) => p.startsWith(`${folder}/`)).map((p) => p.slice(folder.length + 1)));
			if (new Set(entries).size !== entries.length || entries.length !== held.size || !entries.every((e) => held.has(e))) x.at(file, "", `${file} is written by hand; add a file to ${folder}`);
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

function context(input, options, places, made, found, unjudged, entry) {
	// A place the program has not filled leaves the entry unjudged.
	const set = new Proxy({ ...DEFAULTS, ...options, ...places }, {
		get(all, key) {
			if (all[key] === undefined) throw new NotJudged(`the place ${String(key)} is not filled`);
			return all[key];
		},
	});
	return {
		set,
		files: input.files,
		before: input.before,
		made: made ?? {},
		filled: (name) => places?.[name] !== undefined,
		skip: (reason) => unjudged.push({ entry, reason }),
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
	for (const { entry, options, places, made } of input.entries) {
		if (!own(ENTRIES, entry)) {
			notJudged.push({ entry, reason: "no such entry" });
			continue;
		}
		const found = [];
		try {
			ENTRIES[entry](context(input, options, places, made, found, notJudged, entry));
			findings.push(...found);
		} catch (e) {
			// One entry's broken file does not take the others' findings with it.
			notJudged.push({ entry, reason: e instanceof NotJudged ? e.message : `its files are not in the form it reads (${e.message})` });
		}
	}
	return { findings, notJudged };
}
