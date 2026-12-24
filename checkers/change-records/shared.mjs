// What the checks of this folder share: patterns, and the modules a manifest requires.
export function glob(pattern) {
	const body = pattern
		.split(/(\*\*\/|\*\*|\*)/)
		.map((p) => (p === "**/" ? "(?:.*/)?" : p === "**" ? ".*" : p === "*" ? "[^/]*" : p.replace(/[.+?^${}()|[\]\\]/g, "\\$&")))
		.join("");
	return new RegExp(`^${body}$`);
}

export const filled = (value) => typeof value === "string" && value.trim() !== "";

// The paths of a tree that any of the patterns takes.
export function matching(files, patterns) {
	const like = [patterns].flat().map(glob);
	return Object.keys(files).filter((path) => like.some((r) => r.test(path))).sort();
}

const PARTS = ["dependencies", "devDependencies", "optionalDependencies", "peerDependencies"];

// The paths a place takes in the tree or at the base. A place that takes none of either is not judged.
export function placed(x, old, patterns, name) {
	return x.some([...new Set([...matching(x.files, patterns), ...matching(old, patterns)])].sort(), name);
}

// The modules a manifest names itself: not Go's indirect ones, and not a workspace's own packages.
export function required(x, path, files) {
	if (!path.endsWith("go.mod")) {
		const manifest = x.json(path, files);
		return PARTS.flatMap((part) => Object.entries(manifest?.[part] ?? {}))
			.filter(([, range]) => !/^(workspace|file|link):/.test(String(range)))
			.map(([name]) => name);
	}
	const out = [];
	let block = false;
	for (const line of files[path].split("\n").map((l) => l.trim())) {
		if (line === ")") block = false;
		else if (/^require\s*\($/.test(line)) block = true;
		else {
			const found = block ? /^(\S+)\s+v\S+/.exec(line) : /^require\s+(\S+)\s+v\S+/.exec(line);
			if (found && !/\/\/\s*indirect\b/.test(line)) out.push(found[1]);
		}
	}
	return out;
}
