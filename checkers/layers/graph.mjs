// arch.layers.8: a module imports another only along an edge of the one graph file, the graph has no cycle, no
// foundation module has an edge to a business one, and an edge the merge base lacks has a gate-change record.
import { maybeMoved, NotJudged } from "./input.mjs";
import { dirname, imports, json, matcher, place, sources, under } from "./modules.mjs";

const own = (o, k) => Object.prototype.hasOwnProperty.call(o, k);
const spelled = (from, to) => `${from} -> ${to}`;
const isName = (v) => typeof v === "string" && v !== "";

// The module folders by name.
function modules(x, all) {
	const out = new Map();
	for (const manifest of all.filter(matcher(x.set["module-manifests"]))) {
		const folder = dirname(manifest);
		const name = folder.split("/").at(-1);
		if (out.has(name) && out.get(name) !== folder) throw new NotJudged(`two modules are named ${name}`);
		out.set(name, folder);
	}
	if (!out.size) throw new NotJudged("the tree holds no module manifest");
	return out;
}

// The edges a graph file declares, as [from, to].
function edgesOf(graph, path) {
	const edges = graph?.edges;
	if (!Array.isArray(edges) || !edges.every((e) => Array.isArray(e) && e.length === 2 && e.every(isName))) {
		throw new NotJudged(`${path} holds no list \`edges\` of [from, to] pairs`);
	}
	return edges;
}

// Each cycle the edges close, once, as the modules on it.
function cycles(edges) {
	const next = new Map();
	for (const [from, to] of edges) next.set(from, [...(next.get(from) ?? []), to]);
	const done = new Set();
	const out = [];
	const walk = (node, trail) => {
		if (trail.includes(node)) return out.push([...trail.slice(trail.indexOf(node)), node]);
		if (done.has(node)) return;
		for (const to of next.get(node) ?? []) walk(to, [...trail, node]);
		done.add(node);
	};
	for (const node of next.keys()) walk(node, []);
	return out;
}

function records(files, path) {
	if (!own(files, path)) return [];
	const rows = json(files, path)?.changes;
	if (!Array.isArray(rows)) throw new NotJudged(`${path} holds no list \`changes\` of records`);
	return rows.map((row) => row?.adds).filter(isName);
}

// The edges the merge base lacks, each against the records the change added.
function newEdges(x, path, edges) {
	if (x.before === undefined) return x.skip("there is no merge base, so a new edge is not told");
	if (!own(x.before, path)) {
		if (maybeMoved(x.files, x.before, path)) return x.skip(`${path} is not at the merge base`);
		return x.note(`${path} is not at the merge base: nothing to compare with`);
	}
	const base = json(x.before, path);
	// A graph file from before it declared edges has none to compare with.
	if (base?.edges === undefined) return x.note(`${path} declares no edges at the merge base: nothing to compare with`);
	const old = new Set(edgesOf(base, `${path} at the merge base`).map(([from, to]) => spelled(from, to)));
	const fresh = edges.map(([from, to]) => spelled(from, to)).filter((edge) => !old.has(edge));
	if (!fresh.length) return;
	const changes = x.set.changes;
	if (maybeMoved(x.files, x.before, changes)) return x.skip(`${changes} is not at the merge base`);
	// A record counts where the base lacks it.
	const had = records(x.before, changes);
	const added = records(x.files, changes);
	for (const record of had) {
		const at = added.indexOf(record);
		if (at >= 0) added.splice(at, 1);
	}
	for (const edge of fresh.filter((edge) => !added.includes(edge))) {
		x.at(path, "", `the edge ${edge} is new and no gate-change record adds it`);
	}
}

export function moduleGraph(x) {
	x.moved("module-graph", "module-manifests", "changes");
	const test = matcher(x.set.tests);
	const all = sources(x).filter((p) => !test(p));
	const byName = modules(x, all);
	const from = x.set["graph-binds-from"];
	if (!Number.isInteger(from)) throw new NotJudged("the graph-binds-from option is no whole number");
	if (byName.size < from) return x.note(`${byName.size} modules: the graph binds from ${from}`);

	const path = x.set["module-graph"];
	const graph = json(x.files, path);
	const edges = edgesOf(graph, path);
	const unknown = [...new Set(edges.flat().filter((name) => !byName.has(name)))];
	if (unknown.length) x.skip(`${path} has an edge of ${unknown.join(" and ")}, which no module is named`);

	// The innermost module first.
	const folders = [...byName].sort((a, b) => b[1].length - a[1].length);
	const moduleOf = (file) => folders.find(([, folder]) => under(file, folder))?.[0];
	const declared = new Set(edges.map(([a, b]) => spelled(a, b)));
	for (const [file, imported] of imports(x, all)) {
		const [a, b] = [moduleOf(file), moduleOf(imported)];
		if (a === undefined || b === undefined || a === b || declared.has(spelled(a, b))) continue;
		x.at(place(file), "", `${place(file)} imports ${place(imported)}, and ${path} has no edge ${spelled(a, b)}`);
	}

	for (const cycle of cycles(edges)) x.at(path, "", `the graph has a cycle: ${cycle.join(" -> ")}`);

	const foundation = graph.foundation;
	if (!Array.isArray(foundation) || !foundation.every(isName)) x.skip(`${path} holds no list \`foundation\` of module names`);
	else {
		for (const [a, b] of edges.filter(([a, b]) => foundation.includes(a) && !foundation.includes(b))) {
			x.at(path, "", `${a} is foundation and has an edge to ${b}, which is business`);
		}
	}

	newEdges(x, path, edges);
}
