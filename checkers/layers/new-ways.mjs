// arch.ports.15: a library new since the merge base is imported only by its adapter, and a new port has its
// section in the target architecture document.
import { NotJudged } from "./input.mjs";
import { dirname, imports, json, libraryOf, list, matcher, place, sources } from "./modules.mjs";

// The names a manifest requires.
export function required(files, path) {
	if (!path.endsWith("go.mod")) {
		const { dependencies, peerDependencies, optionalDependencies } = json(files, path);
		return Object.keys({ ...dependencies, ...peerDependencies, ...optionalDependencies });
	}
	const out = [];
	let block = false;
	for (const line of files[path].split("\n").map((l) => l.trim())) {
		if (line === ")") block = false;
		else if (/^require \($/.test(line)) block = true;
		else {
			const found = block ? /^(\S+)\s+v\S+/.exec(line) : /^require\s+(\S+)\s+v\S+/.exec(line);
			if (found && !line.endsWith("// indirect")) out.push(found[1]);
		}
	}
	return out;
}

// The names the project's own manifests declare: a dependency on one of them is no outside library.
export function declared(x, manifests) {
	return new Set(
		manifests
			.filter((path) => !dirname(path).split("/").some((part) => list(x.set.skipped).includes(part)))
			.flatMap((path) => {
				if (path.endsWith("go.mod")) return x.files[path].split("\n").flatMap((line) => /^\s*module\s+"?([^\s"]+)/.exec(line)?.slice(1) ?? []);
				const { name } = json(x.files, path);
				return typeof name === "string" ? [name] : [];
			}),
	);
}

export function newWays(x) {
	const old = x.before;
	if (old === undefined) throw new NotJudged("there is no merge base");
	x.moved("manifests", "port-files");
	const manifests = matcher(x.set.manifests);
	const had = new Set(Object.keys(old).filter(manifests).flatMap((m) => required(old, m)));
	const current = Object.keys(x.files).filter(manifests);
	if (!current.length) x.skip("the tree holds no manifest");
	const ownNames = declared(x, current);
	const fresh = current.flatMap((m) => required(x.files, m).filter((name) => !had.has(name) && !ownNames.has(name)).map((name) => [name, m]));
	// Without a report the libraries are not judged, and the ports below still are.
	if (fresh.length && x.made.boundaries === undefined) x.skip("the job made no boundary report");
	else if (fresh.length) {
		const edges = imports(x, sources(x));
		const adapters = x.set["library-adapters"];
		const names = [...Object.keys(adapters), ...current.flatMap((m) => required(x.files, m))];
		for (const [library, manifest] of fresh) {
			if (!Object.prototype.hasOwnProperty.call(adapters, library)) {
				x.at(manifest, library, `${library} is new and no adapter is named for it`);
				continue;
			}
			const adapter = matcher(adapters[library]);
			for (const [from, to] of edges) {
				if (libraryOf(x.files, to, names) === library && !adapter(from)) x.at(place(from), "", `${place(from)} imports ${library}, which only its adapter does`);
			}
		}
	}

	const ports = Object.keys(x.files).filter((p) => matcher(x.set["port-files"])(p) && !Object.prototype.hasOwnProperty.call(old, p));
	if (!ports.length) return;
	const [document] = list(x.set["target-architecture"]);
	if (!Object.prototype.hasOwnProperty.call(x.files, document)) throw new NotJudged(`${document} is not there`);
	const headings = x.files[document].split("\n").filter((l) => l.startsWith("#")).join("\n").toLowerCase();
	for (const port of ports) {
		const name = port.split("/").at(-1).replace(/\.[^.]+$/, "").toLowerCase();
		if (!headings.split(/[^\p{L}\p{N}_-]+/u).includes(name)) x.at(port, "", `${document} has no section for the new port ${name}`);
	}
}
