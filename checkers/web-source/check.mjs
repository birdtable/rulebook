// The rulebook's checks over which files a web project holds, and over its message files.
// check(input) reads nothing but input: the runner reads the files and fills `before`.
import { NotJudged, openInput, renamed } from "./input.mjs";

const DEFAULTS = {
	pages: ["**/pages/*.tsx"],
	messages: ["locales/*.json"],
	base: "en",
};

const own = (o, k) => Object.prototype.hasOwnProperty.call(o, k);

function glob(pattern) {
	const body = pattern
		.split(/(\*\*\/|\*\*|\*)/)
		.map((p) => (p === "**/" ? "(?:.*/)?" : p === "**" ? ".*" : p === "*" ? "[^/]*" : p.replace(/[.+?^${}()|[\]\\]/g, "\\$&")))
		.join("");
	return new RegExp(`^${body}$`);
}

function matching(files, patterns) {
	const take = patterns.map(glob);
	return Object.keys(files)
		.filter((p) => take.some((r) => r.test(p)))
		.sort();
}

function componentFolders(x) {
	if (!x.before) throw new NotJudged("there is no merge base");
	const why = x.moved("component-folders");
	if (why) x.skip(why);
	const roots = [x.set["component-folders"] ?? []].flat().map((p) => p.replace(/\/+$/, ""));
	if (roots.length === 0) throw new NotJudged("the place component-folders names no folder");
	for (const root of roots) {
		const folders = new Map();
		for (const path of Object.keys(x.files).filter((p) => p.startsWith(`${root}/`))) {
			const [name, ...rest] = path.slice(root.length + 1).split("/");
			if (rest.length === 0) continue;
			folders.set(name, [...(folders.get(name) ?? []), rest.join("/")]);
		}
		// A root renamed or misspelt must not hide behind another that has folders.
		if (folders.size === 0) x.skip(`the place component-folders: ${root} holds no component folder`);
		const old = Object.keys(x.before);
		for (const [name, held] of folders) {
			if (old.some((p) => p.startsWith(`${root}/${name}/`))) continue;
			const wanted = {
				module: (f) => f === `${name}.tsx` || f === `${name}.astro`,
				stylesheet: (f) => f === `${name}.module.css` || f === `${name}.css`,
				stories: (f) => /\.stories\.[jt]sx?$/.test(f),
				test: (f) => /\.test\.[jt]sx?$/.test(f),
			};
			const lacks = Object.keys(wanted).filter((k) => !held.some(wanted[k]));
			if (lacks.length) x.at(`${root}/${name}`, 1, `the new component folder lacks its ${lacks.join(", ")}`);
		}
	}
}

// A pattern that takes no file is named, so that another of the list does not hide it.
function hollow(x, key) {
	for (const pattern of [x.set[key]].flat().filter((p) => matching(x.files, [p]).length === 0)) x.skip(`the ${key} pattern ${pattern} matches nothing`);
}

function storyFiles(x) {
	const pages = matching(x.files, x.set.pages).filter((p) => !/\.(stories|test)\.[jt]sx$/.test(p));
	if (pages.length === 0) throw new NotJudged("there is no page file");
	hollow(x, "pages");
	for (const page of pages) {
		const stem = page.replace(/\.[jt]sx$/, "");
		if (![".stories.tsx", ".stories.jsx"].some((end) => own(x.files, stem + end))) x.at(page, 1, "the page has no story file beside it");
	}
}

// The arguments a message names, and which of them it forms plurals on.
function shape(message, path) {
	const names = new Set();
	const plurals = new Set();
	let i = 0;
	const fail = () => {
		throw new NotJudged(`${path} holds a message the check cannot read: ${message}`);
	};
	const skip = () => {
		while (/\s/.test(message[i] ?? "")) i++;
	};
	const word = () => {
		skip();
		const from = i;
		while (i < message.length && !/[\s,{}]/.test(message[i])) i++;
		return message.slice(from, i);
	};
	const body = () => {
		while (i < message.length && message[i] !== "}") {
			if (message[i] === "{") argument();
			else i++;
		}
	};
	const argument = () => {
		i++;
		const name = word();
		names.add(name);
		skip();
		if (message[i] === ",") {
			i++;
			const type = word();
			skip();
			if (type === "plural" || type === "select" || type === "selectordinal") {
				if (type !== "select") plurals.add(name);
				i++;
				for (skip(); i < message.length && message[i] !== "}"; skip()) {
					word();
					skip();
					if (message[i] !== "{") continue;
					i++;
					body();
					i++;
				}
			} else while (i < message.length && message[i] !== "}") i++;
		}
		if (message[i] !== "}") fail();
		i++;
	};
	body();
	if (i < message.length) fail();
	return { names, plurals };
}

// Each locale's messages, with the base language's beside them.
function locales(x) {
	const paths = matching(x.files, x.set.messages);
	const base = paths.filter((p) => p.endsWith(`/${x.set.base}.json`) || p === `${x.set.base}.json`);
	if (base.length === 0) throw new NotJudged(`no message file of the base language ${x.set.base}`);
	hollow(x, "messages");
	const read = (path) => {
		try {
			return JSON.parse(x.files[path]);
		} catch {
			throw new NotJudged(`${path} is not JSON`);
		}
	};
	const folder = (p) => p.slice(0, p.lastIndexOf("/") + 1);
	const held = new Set(base.map(folder));
	for (const path of paths.filter((p) => !held.has(folder(p)))) x.skip(`${path} has no message file of the base language ${x.set.base} beside it`);
	const messages = (from) => {
		const found = read(from);
		if (found === null || typeof found !== "object" || Array.isArray(found) || Object.keys(found).length === 0) throw new NotJudged(`${from} holds no message`);
		return found;
	};
	const out = base.flatMap((from) =>
		paths.filter((p) => p !== from && folder(p) === folder(from)).map((path) => ({ path, base: messages(from), other: read(path) })),
	);
	if (out.length === 0) throw new NotJudged("there is no locale beside the base language");
	return out;
}

function lineOf(text, needle) {
	const at = text.indexOf(needle);
	return at < 0 ? 1 : text.slice(0, at).split("\n").length;
}

const same = (a, b) => a.size === b.size && [...a].every((v) => b.has(v));

const nested = (v) => v !== null && typeof v === "object" && !Array.isArray(v);

// The keys of the base language, at any depth, that the other lacks.
const missing = (base, other, above = "") =>
	Object.entries(base).flatMap(([key, value]) => {
		if (nested(value)) return missing(value, nested(other) && own(other, key) ? other[key] : {}, `${above}${key}.`);
		return own(other, key) ? [] : [`${above}${key}`];
	});

// A text with what `patterns` take turned to blanks, every line end kept, so that a line number still holds.
const blanked = (text, patterns) => patterns.reduce((t, p) => t.replace(p, (hit) => hit.replace(/[^\n]/g, " ")), text);

// A script without its comments. A string is passed over first, so a glob's "/*" opens none.
const uncommented = (text) => text.replace(/("(?:\\.|[^"\\\n])*"|'(?:\\.|[^'\\\n])*'|`(?:\\.|[^`\\])*`)|\/\/.*|\/\*[\s\S]*?\*\//g, (hit, string) => string ?? hit.replace(/[^\n]/g, " "));

// The frontmatter and the comments of an .astro file are no markup.
const MARKUP = [/^---\r?\n[\s\S]*?\n---/, /<!--[\s\S]*?-->/g, /\{\s*\/\*[\s\S]*?\*\/\s*\}/g];
// A tag's name and attributes up to the one named: a quoted value and a braced one may hold a ">".
const attribute = (name) => new RegExp(`<[A-Za-z](?:"[^"]*"|'[^']*'|\\{(?:[^{}]|\\{[^{}]*\\})*\\}|[^'"{}<>])*?\\s(${name})(?=[\\s=/>])`, "g");

function astroFiles(x) {
	const paths = matching(x.files, ["**/*.astro"]);
	if (paths.length === 0) throw new NotJudged("there is no .astro file");
	return paths;
}

function attributeFound(x, paths, name, message) {
	for (const path of paths) {
		const text = blanked(x.files[path], MARKUP);
		for (const hit of text.matchAll(attribute(name))) x.at(path, text.slice(0, hit.index + hit[0].length).split("\n").length, message);
	}
}

// A static project: no server island, no actions folder, no adapter and no server output in its config.
function staticSite(x) {
	const configs = Object.keys(x.files).filter((p) => /(^|\/)astro\.config\.[cm]?[jt]s$/.test(p)).sort();
	attributeFound(x, astroFiles(x), "server:defer", "a server island needs on-demand rendering");
	if (configs.length === 0) x.skip("there is no astro.config file");
	for (const path of configs) {
		const root = path.slice(0, path.lastIndexOf("/") + 1);
		const actions = Object.keys(x.files).filter((p) => p.startsWith(`${root}src/actions/`) || new RegExp(`^${root}src/actions\\.[cm]?[jt]s$`).test(p));
		for (const action of actions.sort()) x.at(action, 1, "actions need on-demand rendering and an adapter");
		const text = uncommented(x.files[path]);
		for (const hit of text.matchAll(/\badapter\s*:|\boutput\s*:\s*["'`](?:server|hybrid)["'`]/g)) {
			x.at(path, text.slice(0, hit.index).split("\n").length, "a static project sets no adapter and no server output");
		}
	}
}

// A viewport tag that stops a reader from zooming, as axe's meta-viewport reads it.
function zoom(x) {
	const paths = matching(x.files, ["**/*.html", "**/*.astro"]);
	if (paths.length === 0) throw new NotJudged("there is no .html or .astro file");
	for (const path of paths) {
		const text = blanked(x.files[path], MARKUP);
		for (const tag of text.matchAll(/<meta\b(?:"[^"]*"|'[^']*'|[^'"<>])*>/gi)) {
			if (!/\bname\s*=\s*["']viewport["']/i.test(tag[0])) continue;
			const content = /\bcontent\s*=\s*(?:"([^"]*)"|'([^']*)')/i.exec(tag[0]);
			if (!content) continue;
			const set = new Map((content[1] ?? content[2]).split(/[,;]/).map((part) => part.split("=").map((s) => s.trim().toLowerCase())));
			const scalable = set.get("user-scalable");
			const most = Number(set.get("maximum-scale"));
			if (scalable === "no" || scalable === "0" || (set.has("maximum-scale") && most >= 0 && most < 2)) {
				x.at(path, text.slice(0, tag.index).split("\n").length, "the viewport tag stops the reader from zooming");
			}
		}
	}
}

// react.components.2: the roles of the widgets a primitive library draws.
const WIDGET = /(?<![-\w])(?<!\b(?:const|let|var)\s+)role\s*=\s*\{?\s*(["'`])(combobox|menu|menuitem|listbox|option|tablist|tab|dialog|tooltip)\1/g;

function handWidgets(x) {
	const paths = matching(x.files, ["**/*.tsx", "**/*.jsx"]).filter((p) => !/\.(test|spec|stories)\.[jt]sx$/.test(p));
	if (paths.length === 0) throw new NotJudged("there is no .tsx or .jsx file");
	for (const path of paths) {
		const text = uncommented(x.files[path]);
		for (const hit of text.matchAll(WIDGET)) x.at(path, text.slice(0, hit.index).split("\n").length, `a ${hit[2]} is written by hand: take it from the shared parts`);
	}
}

export const ENTRIES = {
	"react-components-2-widgets": handWidgets,
	"web-accessibility-6-zoom": zoom,
	"astro-build-1-static": staticSite,
	"astro-lint-1-inline": (x) => attributeFound(x, astroFiles(x), "is:inline", "an inline script or style stands only in a file the entry exempts"),
	"web-parts-20": componentFolders,
	"web-testing-8-file": storyFiles,
	"web-content-10-keys": (x) => {
		for (const { path, base, other } of locales(x)) {
			for (const key of missing(base, other)) x.at(path, 1, `${key} of the base language is missing`);
		}
	},
	"web-content-10-placeholders": (x) => {
		for (const { path, base, other } of locales(x)) {
			for (const [key, message] of Object.entries(base)) {
				if (!own(other, key)) continue;
				if (typeof message !== "string" || typeof other[key] !== "string") throw new NotJudged(`${path} holds ${key} as no string; nested messages are not read`);
				const want = shape(message, path);
				const got = shape(other[key], path);
				if (!same(want.names, got.names) || !same(want.plurals, got.plurals)) {
					x.at(path, lineOf(x.files[path], `"${key}"`), `${key} does not take the placeholders and plurals of the base language`);
				}
			}
		}
	},
};

export function check(input) {
	input = openInput(input);
	const findings = [];
	const notJudged = [];
	for (const { entry, options, places, basePlaces } of input.entries) {
		const run = ENTRIES[entry];
		if (!run) {
			notJudged.push({ entry, reason: "this checker has no such entry" });
			continue;
		}
		// An entry's name starts with its rule's id, and so does every message it writes.
		const rule = entry.split("-", 3).join(".");
		try {
			run({
				set: { ...DEFAULTS, ...options, ...places },
				files: input.files,
				before: input.before,
				moved: (key) => renamed(basePlaces, key, { ...options, ...places }[key]),
				skip: (reason) => notJudged.push({ entry, reason }),
				at: (path, line, message) => findings.push({ entry, path, line, message: `${rule}: ${message}` }),
			});
		} catch (e) {
			// A file of another shape than the entry reads costs that entry only.
			notJudged.push({ entry, reason: e instanceof NotJudged ? e.message : `the entry could not read a file: ${e.message}` });
		}
	}
	return { findings, notJudged };
}
