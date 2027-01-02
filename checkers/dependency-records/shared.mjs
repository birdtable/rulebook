// What the entries of this folder share: the manifests a place takes, their direct requirements, and ranges.
import { NotJudged } from "./read.mjs";

export const filled = (value) => typeof value === "string" && value.trim() !== "";

function glob(pattern) {
	const body = pattern
		.split(/(\*\*\/|\*\*|\*)/)
		.map((p) => (p === "**/" ? "(?:.*/)?" : p === "**" ? ".*" : p === "*" ? "[^/]*" : p.replace(/[.+?^${}()|[\]\\]/g, "\\$&")))
		.join("");
	return new RegExp(`^${body}$`);
}

// The files the place `key` takes. A pattern that takes none is said, and a place that takes none is not judged.
export function taken(x, key) {
	x.moved(key);
	const paths = Object.keys(x.files);
	const out = new Set();
	for (const pattern of [x.set[key]].flat()) {
		const like = glob(pattern);
		const found = paths.filter((path) => like.test(path));
		if (!found.length) x.skip(`the place ${key}: ${pattern} matches nothing`);
		found.forEach((path) => out.add(path));
	}
	return x.some([...out].sort(), key);
}

// The line of a go.mod's direct requirement: what stands after the module's name is its version.
const INDIRECT = /\/\/\s*indirect(\s*;|\s*$)/;

// The modules a go.mod requires itself, each with the version it takes: a replace by another module's version
// stands for the required one, and one by a folder takes the module out. A replace that names a version holds for
// that version alone, and comes before one that names none.
function goRequired(text) {
	const out = new Map();
	const replaced = [];
	let block = "";
	text.split("\n").forEach((raw, i) => {
		const line = raw.trim();
		const code = line.replace(/\s*\/\/.*$/, "");
		const opens = /^(require|replace|exclude|retract)\s*\($/.exec(code);
		if (code === ")") block = "";
		else if (opens) block = opens[1];
		else {
			const words = code.split(/\s+/).map((word) => word.replace(/^["`]|["`]$/g, ""));
			const directive = block || words.shift();
			if (directive === "require" && words[1] && !INDIRECT.test(line)) out.set(words[0], { name: words[0], version: words[1], line: i + 1 });
			else if (directive === "replace" && words.includes("=>")) {
				const arrow = words.indexOf("=>");
				const [module, version] = words.slice(arrow + 1);
				replaced.push({ of: words[0], at: arrow === 2 ? words[1] : undefined, module, version, line: i + 1 });
			}
		}
	});
	return [...out.values()].flatMap((one) => {
		const holds = replaced.filter(({ of, at }) => of === one.name && (at === undefined || at === one.version));
		const by = holds.find(({ at }) => at !== undefined) ?? holds[0];
		if (by === undefined) return [one];
		// A replacement by a folder has no version and brings in no module.
		return by.version ? [{ name: one.name, version: by.version, line: by.line }] : [];
	});
}

const npmLine = (text, name) => {
	const at = text.indexOf(`${JSON.stringify(name)}:`);
	return at < 0 ? 1 : text.slice(0, at).split("\n").length;
};

// What a manifest requires itself: {name, version, part, line}. A workspace's own packages and links are none.
export function required(x, path, parts) {
	if (path.endsWith("go.mod")) return goRequired(x.text(path)).map((one) => ({ ...one, part: "require" }));
	const manifest = x.json(path);
	return parts.flatMap((part) =>
		Object.entries(manifest?.[part] ?? {})
			.filter(([, range]) => !/^(workspace|file|link|portal):/.test(String(range)))
			.map(([name, range]) => {
				// An alias brings in the package it names, whatever it is called here.
				const alias = /^npm:(@?[^@]+)(?:@(.*))?$/.exec(String(range));
				return { name: alias?.[1] ?? name, key: name, version: alias ? (alias[2] ?? "") : String(range), part, line: npmLine(x.text(path), name) };
			}),
	);
}

const VERSION = /^v?(\d+|x|\*)(?:\.(\d+|x|\*)){0,2}(?:-[0-9A-Za-z.-]+)?(?:\+[0-9A-Za-z.-]+)?$/;

// The majors one side of a range between `||` admits, as [lowest, highest], or nothing where it is not read.
function majorsOf(alternative) {
	const text = alternative.trim().replace(/([<>]=?|=|\^|~)\s+/g, "$1");
	if (text === "" || text === "*" || text === "x") return [0, Infinity];
	const hyphen = /^(\S+)\s+-\s+(\S+)$/.exec(text);
	const words = hyphen ? [`>=${hyphen[1]}`, `<=${hyphen[2]}`] : text.split(/\s+/);
	let low = 0;
	let high = Infinity;
	for (const word of words) {
		const [, operator = "", version] = /^([<>]=?|=|\^|~>?)?(.*)$/.exec(word);
		if (!VERSION.test(version)) return undefined;
		const [major, minor, patch] = version.replace(/^v/, "").split(/[-+]/)[0].split(".");
		if (major === "x" || major === "*") continue;
		const m = Number(major);
		const zero = (part) => part === undefined || part === "0" || part === "x" || part === "*";
		if (operator === ">=" || operator === ">") low = Math.max(low, m);
		else if (operator === "<") high = Math.min(high, zero(minor) && zero(patch) ? m - 1 : m);
		else if (operator === "<=") high = Math.min(high, m);
		else {
			low = Math.max(low, m);
			high = Math.min(high, m);
		}
	}
	return [low, high];
}

// The majors a range admits, one pair for each alternative, or nothing where a part of it is not read.
export function majors(range) {
	const each = String(range).split("||").map(majorsOf);
	return each.includes(undefined) ? undefined : each;
}

export function unread(what) {
	throw new NotJudged(what);
}
