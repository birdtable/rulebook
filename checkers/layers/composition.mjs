// arch.ports.13: one composition file is the only place that imports the module manifests, it composes the
// modules the graph file lists, and the shell reaches a module by no other way than its manifest, its public
// entry and, from the router, its pages.
import { NotJudged } from "./input.mjs";
import { dirname, imports, json, list, matcher, place, report, sources, under } from "./modules.mjs";

export function composition(x) {
	const all = sources(x);
	const manifests = all.filter(matcher(x.set["module-manifests"]));
	if (!manifests.length) throw new NotJudged("the tree holds no module manifest");
	const [composed] = list(x.set.composition);
	// Unlisted, it would read as a composition that imports nothing.
	if (!Object.prototype.hasOwnProperty.call(report(x).files, composed)) throw new NotJudged(`the boundary report does not list ${composed}`);
	const edges = imports(x, all);
	const name = (manifest) => dirname(manifest).split("/").at(-1);

	for (const [from, to] of edges) {
		if (from !== composed && manifests.includes(to)) x.at(place(from), "", `${place(from)} imports the manifest ${to}; only ${composed} does`);
	}
	const taken = manifests.filter((m) => edges.some(([from, to]) => from === composed && to === m));
	for (const m of manifests.filter((m) => !taken.includes(m))) x.at(composed, "", `${composed} does not import the manifest ${m}`);

	const graph = x.set["module-graph"];
	const listed = json(x.files, graph).modules;
	if (!Array.isArray(listed)) throw new NotJudged(`${graph} holds no list of modules`);
	for (const module of listed.filter((module) => !taken.map(name).includes(module))) x.at(graph, module, `${graph} lists ${module} and ${composed} does not compose it`);
	for (const module of taken.map(name).filter((module) => !listed.includes(module))) x.at(composed, "", `${composed} composes ${module} and ${graph} does not list it`);

	const shell = matcher(x.set["app-shell"]);
	if (!all.some(shell)) x.skip("the tree holds no file of the app shell");
	const router = matcher(x.set["app-router"]);
	const entry = matcher(x.set["module-entries"]);
	const page = matcher(x.set["module-pages"]);
	for (const [from, to] of edges.filter(([from]) => shell(from))) {
		const module = manifests.map(dirname).find((folder) => under(to, folder));
		if (module === undefined || manifests.includes(to) || entry(to) || (router(from) && page(to))) continue;
		x.at(place(from), "", `${place(from)} reaches ${place(to)} inside ${module} past its manifest, public entry and pages`);
	}
}
