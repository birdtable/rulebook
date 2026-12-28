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
	for (const pattern of [patterns].flat()) {
		if (!matching(x.files, pattern).length && !matching(old, pattern).length) x.skip(`the place ${name}: ${pattern} matches nothing`);
	}
	return x.some([...new Set([...matching(x.files, patterns), ...matching(old, patterns)])].sort(), name);
}

// The modules a manifest names itself: not Go's indirect ones, and not a workspace's own packages.
export function required(x, path, files) {
	if (!path.endsWith("go.mod")) {
		const manifest = x.json(path, files);
		return PARTS.flatMap((part) => Object.entries(manifest?.[part] ?? {}))
			.filter(([, range]) => !/^(workspace|file|link):/.test(String(range)))
			// An alias brings in the package it names, whatever it is called here.
			.map(([name, range]) => /^npm:(@?[^@]+)/.exec(String(range))?.[1] ?? name);
	}
	const out = [];
	let block = "";
	for (const line of files[path].split("\n").map((l) => l.trim())) {
		const code = line.replace(/\s*\/\/.*$/, "");
		const opens = /^(require|replace)\s*\($/.exec(code);
		if (code === ")") block = "";
		else if (opens) block = opens[1];
		else {
			const directive = block || /^(require|replace)\s/.exec(code)?.[1];
			const body = block ? code : code.replace(/^(require|replace)\s+/, "");
			// A replacement by a module, not by a folder, brings that module in.
			const found = directive === "require" ? /^(\S+)\s+v\S+/.exec(body) : directive === "replace" ? /=>\s*([^./\s]\S*)\s+v\S+$/.exec(body) : null;
			if (found && !/\/\/\s*indirect\b/.test(line)) out.push(found[1]);
		}
	}
	return out;
}
