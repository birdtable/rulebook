// Four rules about who may import what, from the report and the places a project has named.
// arch.ports.1: a core file imports no impure package and no library that has an adapter.
// arch.ports.6: an outside library is imported by its adapter alone.
// arch.layers.5: a module is reached from outside by its public entry alone.
// store.seams.1: the entry layer imports no storage client.
import { NotJudged } from "./input.mjs";
import { dirname, imports, libraryOf, matcher, place, sources, under } from "./modules.mjs";
import { declared, required } from "./new-ways.mjs";

// The files of the tree the rules are about: a test may reach what its subject may not.
function shipped(x) {
	const test = matcher(x.set.tests);
	return sources(x).filter((p) => !test(p));
}

// The files of one layer of the table. A table without it, or a layer without files, is not checked.
function layer(x, name) {
	const patterns = x.set.layers[name];
	if (patterns === undefined) throw new NotJudged(`the layers name no ${name} layer`);
	const held = shipped(x).filter(matcher(patterns));
	if (!held.length) throw new NotJudged(`the ${name} layer holds no source file`);
	return held;
}

export function corePure(x) {
	const core = layer(x, x.set["core-layer"]);
	const adapters = x.filled("library-adapters") ? x.set["library-adapters"] : {};
	if (typeof adapters !== "object" || adapters === null || Array.isArray(adapters)) throw new NotJudged("library-adapters is no table of libraries");
	const libraries = Object.keys(adapters);
	if (!x.filled("library-adapters")) x.skip("no library is named with its adapter, so only the standard library's impure packages are looked for");
	if (!Array.isArray(x.set.impure)) throw new NotJudged("the impure option is no list of package names");
	const impure = new Set(x.set.impure);
	if (!impure.size && !libraries.length) throw new NotJudged("no impure package and no library is named");
	for (const [from, to] of imports(x, core)) {
		if (impure.has(to.replace(/^node:/, "")) || libraryOf(x.files, to, libraries) !== undefined) {
			x.at(place(from), "", `${place(from)} is core and imports ${to}, which an adapter reaches`);
		}
	}
}

export function oneAdapter(x) {
	const adapters = x.set["library-adapters"];
	x.widened("library-adapters");
	const manifests = Object.keys(x.files).filter(matcher(x.set.manifests)).sort();
	if (!manifests.length) throw new NotJudged("the tree holds no manifest");
	const ownNames = declared(x, manifests);
	const names = Object.keys(adapters);
	for (const manifest of manifests) {
		for (const name of required(x.files, manifest)) {
			names.push(name);
			if (!ownNames.has(name) && !Object.prototype.hasOwnProperty.call(adapters, name)) x.at(manifest, name, `no adapter is named for ${name}`);
		}
	}
	const code = shipped(x);
	if (!code.length) throw new NotJudged("the tree holds no source file");
	for (const [from, to] of imports(x, code)) {
		const library = libraryOf(x.files, to, names);
		if (library !== undefined && Object.prototype.hasOwnProperty.call(adapters, library) && !matcher(adapters[library])(from)) {
			x.at(place(from), "", `${place(from)} imports ${library}, which only its adapter does`);
		}
	}
}

export function publicEntry(x) {
	const all = shipped(x);
	const manifests = all.filter(matcher(x.set["module-manifests"]));
	if (!manifests.length) throw new NotJudged("the tree holds no module manifest");
	// The innermost module first.
	const modules = manifests.map(dirname).sort((a, b) => b.length - a.length);
	const entry = matcher(x.set["module-entries"]);
	const routed = x.filled("app-router") && x.filled("module-pages");
	const router = routed ? matcher(x.set["app-router"]) : () => false;
	const page = routed ? matcher(x.set["module-pages"]) : () => false;
	for (const [from, to] of imports(x, all)) {
		const module = modules.find((folder) => under(to, folder));
		if (module === undefined || under(from, module) || manifests.includes(to) || entry(to) || (router(from) && page(to))) continue;
		// Go imports a package: the module's own, one the entries name, or one that holds an entry file.
		const folder = dirname(to);
		if (from.endsWith(".go") && (folder === module || entry(folder) || all.some((p) => dirname(p) === folder && entry(p)))) continue;
		x.at(place(from), "", `${place(from)} reaches ${place(to)} inside ${module} past its public entry`);
	}
}

export function storeSeam(x) {
	const entries = layer(x, x.set["entry-layer"]);
	const clients = x.set["storage-clients"];
	if (!Array.isArray(clients) || !clients.length) throw new NotJudged("the storage-clients option names no client");
	for (const [from, to] of imports(x, entries)) {
		const client = libraryOf(x.files, to, clients);
		if (client !== undefined) x.at(place(from), "", `${place(from)} is in the entry layer and imports the storage client ${client}`);
	}
}
