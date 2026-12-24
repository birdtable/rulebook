// go.layout.1: a Go program's packages lie under cmd/<name>/ and internal/, adapters under one host folder, no
// folder is named pkg, and every package is in a layer. The project's parameters file says whether it is a library.
import { NotJudged } from "./input.mjs";
import { dirname, json, list, matcher, under } from "./modules.mjs";

const UNREAD = ["testdata", "tools", "vendor"];

export function goLayout(x) {
	const { kind } = json(x.files, x.set.parameters) ?? {};
	if (typeof kind !== "string" || !kind) throw new NotJudged(`${x.set.parameters} declares no kind`);
	if (kind === "lib") return;
	if (!x.set["program-kinds"].includes(kind)) throw new NotJudged(`${x.set.parameters}: the kind is neither "lib" nor one of the program kinds`);
	const paths = Object.keys(x.files).sort();
	const modules = paths.filter((p) => p === "go.mod" || p.endsWith("/go.mod")).map(dirname);
	if (!modules.length) throw new NotJudged("the tree holds no go.mod");
	const packages = new Map();
	for (const path of paths) {
		const parts = dirname(path).split("/").filter(Boolean);
		const name = path.slice(path.lastIndexOf("/") + 1);
		// The go tool reads no file or folder that starts with a dot or an underscore.
		if (!path.endsWith(".go") || /^[._]/.test(name) || parts.some((p) => UNREAD.includes(p) || /^[._]/.test(p))) continue;
		let clause;
		try {
			const text = x.files[path];
			if (/^\/\/go:build ignore\s*$/m.test(text)) continue;
			clause = /^\s*package\s+(\w+)/m.exec(text.replace(/\/\*[\s\S]*?\*\/|\/\/.*$/gm, ""))?.[1];
		} catch (e) {
			if (!(e instanceof NotJudged)) throw e;
		}
		if (!clause) {
			x.skip(`${path}: its package clause cannot be read`);
			continue;
		}
		const dir = dirname(path);
		if (!packages.has(dir)) packages.set(dir, []);
		packages.get(dir).push({ path, clause, test: name.endsWith("_test.go") });
	}
	if (!packages.size) throw new NotJudged("no Go file was read");

	const layers = x.filled("layers") ? Object.values(x.set.layers).map((patterns) => matcher(patterns)) : undefined;
	if (!layers) x.skip("the place layers is not filled: no package is held to a layer");
	const adapters = x.filled("library-adapters") ? Object.values(x.set["library-adapters"]).flatMap(list) : undefined;
	if (!adapters) x.skip("the place library-adapters is not filled: no adapter is held to the host folder");
	const adapter = adapters && matcher(adapters);
	const host = x.set.hostFolder;
	const core = x.filled("layers") ? x.set.layers[x.set["core-layer"]] : undefined;
	if (layers && !core) x.skip(`the layers name no ${x.set["core-layer"]} layer: no core package is held out of ${host}/`);
	const inCore = core && matcher(core);

	for (const [dir, files] of packages) {
		const root = modules.filter((m) => !m || under(dir, m)).sort((a, b) => b.length - a.length)[0];
		const source = files.filter((f) => !f.test);
		const first = source[0] ?? files[0];
		if (root === undefined) {
			x.skip(`${first.path}: it lies under no go.mod`);
			continue;
		}
		const inside = root && dir ? dir.slice(root.length + 1) : dir;
		const found = (message) => x.at(first.path, `package ${first.clause}`, `${dir || "."}: ${message}`);
		if (inside.split("/").includes("pkg")) found("a folder is named pkg");
		if (!source.length) continue;
		if (source.some((f) => f.clause === "main")) {
			if (!/^cmd\/[^/]+$/.test(inside)) found("a main package outside cmd/<name>/");
		} else if (!/^(cmd|internal)(\/|$)/.test(inside)) found("a package outside cmd/ and internal/");
		if (adapter && (adapter(dir) || source.some((f) => adapter(f.path))) && !under(inside, host)) found(`an adapter outside ${host}/`);
		if (under(inside, host) && source.some((f) => inCore?.(f.path))) found(`a core package under ${host}/`);
		if (layers && !layers.some((matches) => source.some((f) => matches(f.path)) || matches(dir || "."))) found("a package in no layer");
	}
}
