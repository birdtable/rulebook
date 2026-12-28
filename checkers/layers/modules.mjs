// Paths and the imports of a project, for every check of this folder. Nothing here reads a source file: the
// imports come from the report the project's boundary tool made.
import { NotJudged } from "./input.mjs";

export const list = (v) => [v].flat();
// The endings the report's two tools read. Of any other file it says nothing.
export const SCRIPTS = [".cjs", ".cts", ".js", ".jsx", ".mjs", ".mts", ".ts", ".tsx"];
// Where a finding over an import lies. go list gives imports for a package, so for Go it is the folder.
export const place = (path) => (path.endsWith(".go") ? dirname(path) || "." : path);
export const dirname = (p) => (p.includes("/") ? p.slice(0, p.lastIndexOf("/")) : "");
export const under = (path, folder) => path === folder || path.startsWith(`${folder}/`);

// The library an import belongs to: the longest of the names it lies under. A tracked path is the tree's own.
export function libraryOf(files, to, names) {
	if (Object.prototype.hasOwnProperty.call(files, to)) return undefined;
	return names.filter((name) => under(to, name)).sort((a, b) => b.length - a.length)[0];
}

// A path pattern; "dir/..." is Go's spelling of "dir/**".
export const spelled = (pattern) => pattern.replace(/\/\.\.\.$/, "/**");

function glob(pattern) {
	const body = spelled(pattern)
		.split(/(\*\*\/|\*\*|\*)/)
		.map((p) => (p === "**/" ? "(?:.*/)?" : p === "**" ? ".*" : p === "*" ? "[^/]*" : p.replace(/[.+?^${}()|[\]\\]/g, "\\$&")))
		.join("");
	return new RegExp(`^${body}$`);
}

// A test of whether a path, a file or a folder, lies under one of the patterns.
export function matcher(patterns) {
	// Only "dir/**" takes the folder itself: under "dir/*" the slash alone would match an empty name.
	const all = list(patterns).map((p) => [glob(p), spelled(p).endsWith("/**")]);
	return (path) => all.some(([r, below]) => r.test(path) || (below && r.test(`${path}/`)));
}

// The patterns of a list, or of a table of lists, that no tracked file and no folder of one lies under.
export function unmatched(files, value) {
	const patterns = typeof value === "object" && !Array.isArray(value) && value !== null ? Object.values(value).flat() : list(value);
	const paths = new Set();
	for (const path of Object.keys(files)) {
		const parts = path.split("/");
		parts.forEach((_, i) => paths.add(parts.slice(0, i + 1).join("/")));
	}
	const all = [...paths];
	return patterns.filter((p) => typeof p === "string" && !all.some(matcher(p)));
}

export function json(files, path) {
	if (!Object.prototype.hasOwnProperty.call(files, path)) throw new NotJudged(`${path} is not there`);
	try {
		return JSON.parse(files[path]);
	} catch (e) {
		if (e instanceof NotJudged) throw e;
		throw new NotJudged(`${path} is not JSON`);
	}
}

export const sources = (x) =>
	Object.keys(x.files)
		.filter((p) => x.set.sources.some((e) => p.endsWith(e)) && !dirname(p).split("/").some((part) => list(x.set.skipped).includes(part)))
		.sort();

// {"layers": [the layers it enforces, where the project's rules were read], "files": {path it parsed: [what it imports, a tracked path or a
// package's name]}}
export function report(x) {
	const made = x.made.boundaries;
	if (made === undefined) throw new NotJudged("the job made no boundary report");
	let out;
	try {
		out = JSON.parse(made.text);
	} catch {
		throw new NotJudged(`${made.path} is not JSON`);
	}
	if ((out?.layers !== undefined && !Array.isArray(out.layers)) || typeof out.files !== "object" || out.files === null) {
		throw new NotJudged(`${made.path} is not a boundary report`);
	}
	return out;
}

// The imports of those files, as [from, to]. A file the report does not list leaves the entry not judged.
export function imports(x, paths) {
	const { files } = report(x);
	const missing = paths.filter((p) => !Object.prototype.hasOwnProperty.call(files, p));
	if (missing.length) x.skip(`the boundary report lists ${missing.length} source files too few, the first ${missing[0]}`);
	return paths.filter((p) => !missing.includes(p)).flatMap((p) => files[p].map((to) => [p, to]));
}
