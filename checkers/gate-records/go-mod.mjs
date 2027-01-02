// The modules a go.mod brings in itself: its direct requirements, and the modules its replace lines name.
// A replacement by a folder brings in no module, and exclude and retract bring in nothing.
// Each checker that reads go.mod holds a copy of this file.

// Go takes a comment as "indirect" where the whole of it is that word, or starts with "indirect;" and goes on.
const INDIRECT = /^\/\/[^\S\ufeff]*indirect(;[^\S\ufeff]+\S[^]*)?$/;

export function goModules(text, { replaces = true } = {}) {
	const out = [];
	let block = "";
	for (const line of text.split("\n").map((l) => l.replace(/^[ \t\r]+|[ \t\r]+$/g, ""))) {
		const code = line.replace(/\s*\/\/[^]*$/, "");
		const opens = /^(require|replace|exclude|retract)\s*\($/.exec(code);
		if (code === ")") block = "";
		else if (opens) block = opens[1];
		else {
			const words = code.split(/\s+/).map((word) => word.replace(/^["`]|["`]$/g, ""));
			const directive = block || words.shift();
			if (directive === "require" && /^v\S/.test(words[1] ?? "")) {
				if (!INDIRECT.test(/\/\/[^]*$/.exec(line)?.[0] ?? "")) out.push(words[0]);
			} else if (directive === "replace" && replaces && words.includes("=>")) {
				const [module, version] = words.slice(words.indexOf("=>") + 1);
				if (/^v\S/.test(version ?? "")) out.push(module);
			}
		}
	}
	// Required and replaced by itself is one module.
	return [...new Set(out)];
}
