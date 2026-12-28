// The rulebook's checks over a project's built web output.
// check(input) reads nothing but input: `files` holds the tracked files, an entry's `made.out` the built
// folder as {path, files}, each file {path, text}; one that isn't text comes without text.
import { gzipSync } from "node:zlib";
import { NotJudged, openInput } from "./input.mjs";

const DEFAULTS = {
	server: ["server/**", "**/entry.server.*"],
	// Set where a daemon embeds the output; an empty output is asked only then.
	embedded: false,
	budget: "budget.json",
	classes: { core: ["**"] },
	scripted: "scripted.json",
	origins: "origins.json",
};

const own = (o, k) => Object.prototype.hasOwnProperty.call(o, k);

function glob(pattern) {
	const body = pattern
		.split(/(\*\*\/|\*\*|\*)/)
		.map((p) => (p === "**/" ? "(?:.*/)?" : p === "**" ? ".*" : p === "*" ? "[^/]*" : p.replace(/[.+?^${}()|[\]\\]/g, "\\$&")))
		.join("");
	return new RegExp(`^${body}$`);
}

function lineAt(text, index) {
	return text.slice(0, index).split("\n").length;
}

function json(files, path) {
	try {
		return JSON.parse(files[path]);
	} catch {
		throw new NotJudged(`${path} is not JSON`);
	}
}

// The built folder: its own path, ending in "/", and its files, each with its name under it.
function folder(x) {
	const { path, files } = x.made.out ?? {};
	if (typeof path !== "string" || !Array.isArray(files)) throw new NotJudged("out was not made in this run; build first");
	const names = files
		.map((f) => ({ path: f.path, text: f.text, name: f.path.slice(path.length) }))
		.sort((a, b) => a.path.localeCompare(b.path));
	return { path, names };
}

// The built files, where there is something to judge.
function built(x) {
	const { path, names } = folder(x);
	if (names.length === 0) throw new NotJudged(`${path} holds no file`);
	return names;
}

function textOf(file) {
	if (typeof file.text !== "string") throw new NotJudged(`${file.path} is not text`);
	return file.text;
}

// The tags of a page. What a script or a style holds, and what a comment holds, is no tag.
function tags(html) {
	const blank = (s) => s.replace(/[^\n]/g, " ");
	// In one pass, so that a `<!--` inside a script's string opens no comment.
	const text = html.replace(/<!--(?:>|->|[\s\S]*?--!?>)|(<(script|style)\b(?:"[^"]*"|'[^']*'|[^'">])*>)([\s\S]*?)(?=<\/\2)/gi, (all, open, name, body) =>
		open ? open + blank(body) : blank(all),
	);
	return [...text.matchAll(/<([a-zA-Z][\w:-]*)((?:"[^"]*"|'[^']*'|[^'">])*)>/g)].map((m) => {
		const attributes = {};
		for (const a of m[2].matchAll(/([^\s=/"']+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'>]+)))?/g)) {
			// Of two attributes of one name a browser takes the first.
			const name = a[1].toLowerCase();
			if (!Object.hasOwn(attributes, name)) attributes[name] = a[2] ?? a[3] ?? a[4] ?? "";
		}
		return { name: m[1].toLowerCase(), attributes, line: lineAt(text, m.index) };
	});
}

const rels = (tag) => (tag.attributes.rel ?? "").toLowerCase().split(/\s+/);

function runsScript(tag) {
	if (tag.name === "script") {
		const type = (tag.attributes.type ?? "").toLowerCase();
		return type === "" || type === "module" || /(java|ecma)script|^importmap$/.test(type);
	}
	if (tag.name === "link" && rels(tag).includes("modulepreload")) return true;
	return Object.keys(tag.attributes).some((a) => /^on[a-z]+$/.test(a));
}

function scripts(x) {
	const listed = own(x.files, x.set.scripted) ? json(x.files, x.set.scripted) : {};
	if (listed === null || typeof listed !== "object" || Array.isArray(listed)) throw new NotJudged(`${x.set.scripted} is not a map of pages`);
	const pages = built(x).filter(({ name }) => name.endsWith(".html"));
	if (pages.length === 0) throw new NotJudged(`${x.made.out.path} holds no page`);
	for (const page of pages) {
		const { path, name } = page;
		if (own(listed, name)) continue;
		const found = tags(textOf(page)).find(runsScript);
		if (found) x.at(path, found.line, `${name} is not listed as needing script and has a ${found.name} that runs one`);
	}
}

// The addresses a page or a sheet loads by itself. A link a person follows is not one.
function loads(path, text) {
	const out = [];
	const css = (body, line) => {
		const bare = body.replace(/\/\*[\s\S]*?\*\//g, (s) => s.replace(/[^\n]/g, " "));
		for (const m of bare.matchAll(/url\(\s*["']?([^"')\s]+)|@import\s+["']([^"']+)/g)) {
			out.push({ url: m[1] ?? m[2], line: line + lineAt(bare, m.index) - 1 });
		}
	};
	if (path.endsWith(".css")) css(text, 1);
	if (!path.endsWith(".html")) return out;
	for (const tag of tags(text)) {
		const a = tag.attributes;
		const add = (url) => url && out.push({ url, line: tag.line });
		if (tag.name !== "a" && tag.name !== "area") {
			add(a.src);
			add(a.poster);
			if (a.srcset) for (const one of a.srcset.split(",")) add(one.trim().split(/\s+/)[0]);
		}
		if (tag.name === "object") add(a.data);
		if (tag.name === "link" && rels(tag).some((r) => /^(stylesheet|preload|modulepreload|prefetch|preconnect|icon|apple-touch-icon|manifest)$/.test(r))) add(a.href);
		if (a.style) css(a.style, tag.line);
	}
	for (const m of text.matchAll(/<style\b[^>]*>([\s\S]*?)<\/style>/gi)) css(m[1], lineAt(text, m.index));
	return out;
}

const origin = (url) => {
	try {
		return new URL(url, "https://self.invalid/").origin;
	} catch {
		return url;
	}
};

// The origin other than the page's own that an address loads from, as a browser resolves it. Both schemes: on a
// page of the other one, "https:/host" names a host.
function foreign(url, base) {
	for (const scheme of ["https:", "http:"]) {
		const page = `${scheme}//self.invalid/`;
		try {
			const to = new URL(url, base === undefined ? page : new URL(base, page));
			if (/^https?:$/.test(to.protocol) && to.hostname !== "self.invalid") return to.origin;
		} catch {
			return url;
		}
	}
	return undefined;
}

function origins(x) {
	const listed = own(x.files, x.set.origins) ? json(x.files, x.set.origins) : [];
	if (!Array.isArray(listed)) throw new NotJudged(`${x.set.origins} is not a list of origins`);
	const allowed = new Set(listed.map(origin));
	const shown = built(x).filter(({ name }) => /\.(html|css)$/.test(name));
	if (shown.length === 0) throw new NotJudged(`${x.made.out.path} holds no page or stylesheet`);
	for (const file of shown) {
		const { path } = file;
		const text = textOf(file);
		const base = path.endsWith(".html") ? tags(text).find((t) => t.name === "base" && t.attributes.href)?.attributes.href : undefined;
		for (const { url, line } of loads(path, text)) {
			const from = foreign(url, base);
			if (from !== undefined && !allowed.has(from)) x.at(path, line, `loads ${url}, whose origin is not on the allow list`);
		}
	}
}

function budgets(x) {
	if (!own(x.files, x.set.budget)) throw new NotJudged(`${x.set.budget} is not there`);
	const limits = json(x.files, x.set.budget);
	const files = built(x);
	const classes = Object.entries(x.set.classes).map(([name, patterns]) => [name, patterns.map(glob)]);
	if (Object.keys(limits).length === 0) throw new NotJudged(`${x.set.budget} sets no limit`);
	for (const [key, limit] of Object.entries(limits)) {
		const [kind, group] = key.split(":");
		const takes = classes.find(([name]) => name === group)?.[1];
		if (!["js", "css", "html"].includes(kind) || !takes) throw new NotJudged(`${x.set.budget} names ${key}, which is no kind and class the check reads`);
		if (!Number.isFinite(limit)) throw new NotJudged(`${x.set.budget}: the limit of ${key} is not a number of bytes`);
		const taken = files.filter(({ name }) => (name.endsWith(`.${kind}`) || (kind === "js" && name.endsWith(".mjs"))) && takes.some((r) => r.test(name)));
		// A kind a project has none of is 0 bytes; a class that takes no file at all judges nothing.
		if (!files.some(({ name }) => takes.some((r) => r.test(name)))) throw new NotJudged(`the class ${group} takes no built file`);
		for (const [i, r] of takes.entries()) {
			if (!files.some(({ name }) => r.test(name))) x.skip(`the class ${group}: ${x.set.classes[group][i]} takes no built file`);
		}
		const sum = taken.reduce((n, file) => n + gzipSync(textOf(file), { level: 9 }).length, 0);
		if (sum > limit) {
			const line = lineAt(x.files[x.set.budget], Math.max(0, x.files[x.set.budget].indexOf(`"${key}"`)));
			x.at(x.set.budget, line, `${key} is ${sum} bytes compressed, over its limit of ${limit}`);
		}
	}
}

export const ENTRIES = {
	"web-delivery-7-server": (x) => {
		if (!x.set.server.length) throw new NotJudged("server names no pattern");
		const server = x.set.server.map(glob);
		for (const { path, name } of built(x)) {
			if (server.some((r) => r.test(name))) x.at(path, 1, "a server entry is in the built web output");
		}
	},
	"web-delivery-7-empty": (x) => {
		if (!x.set.embedded) throw new NotJudged("no daemon is named as embedding the output");
		const { path, names } = folder(x);
		const real = names.filter(({ name }) => !/^\.(git)?keep$/.test(name));
		if (real.length === 0) x.at(path, 1, "the built output a daemon embeds is empty");
	},
	"web-speed-1": budgets,
	"web-speed-2": scripts,
	"web-speed-7": origins,
};

export function check(input) {
	input = openInput(input);
	const findings = [];
	const notJudged = [];
	for (const { entry, options, places, made } of input.entries) {
		const run = own(ENTRIES, entry) ? ENTRIES[entry] : undefined;
		if (!run) {
			notJudged.push({ entry, reason: "this checker has no such entry" });
			continue;
		}
		try {
			const skipped = new Set();
			run({ set: { ...DEFAULTS, ...options, ...places }, files: input.files ?? {}, made: made ?? {}, skip: (reason) => skipped.add(reason), at: (path, line, message) => findings.push({ entry, path, line, message }) });
			for (const reason of skipped) notJudged.push({ entry, reason });
		} catch (e) {
			// A file of another shape than the entry reads costs that entry only.
			notJudged.push({ entry, reason: e instanceof NotJudged ? e.message : `the entry could not read a file: ${e.message}` });
		}
	}
	return { findings, notJudged };
}
