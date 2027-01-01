// The boundary report, made from what two tools print: dependency-cruiser's JSON and `go list -json`. The job
// runs the tools and calls layerReport; nothing here opens a file or starts anything. Every name in either text
// is data: a path counts only where the tree tracks it, and a package's name is held to its form.
import { posix } from "node:path";
import { NotJudged } from "./input.mjs";
import { DEFAULTS } from "./check.mjs";
import { SCRIPTS, dirname, list, matcher } from "./modules.mjs";

const NAME = /^[\w@~.:+-][\w@~.:+\/-]*$/;
const script = (path) => SCRIPTS.some((ending) => path.endsWith(ending));
const join = (folder, path) => posix.join(folder || ".", path);

function parsed(text, what) {
	try {
		return JSON.parse(text);
	} catch {
		throw new NotJudged(`${what} did not print JSON`);
	}
}

// The rules that forbid something from a path: severity error, from.path set and `to` not empty.
function forbidding(folder, rules) {
	return list(rules ?? []).flatMap((rule) => {
		const { severity, scope, from, to } = rule ?? {};
		if (severity !== "error" || scope === "folder" || from?.path === undefined || from.orphan !== undefined) return [];
		if (typeof to !== "object" || to === null || !Object.keys(to).length) return [];
		try {
			const takes = list(from.path).map((p) => new RegExp(p));
			const leaves = list(from.pathNot ?? []).map((p) => new RegExp(p));
			return [{ folder, takes, leaves }];
		} catch {
			return [];
		}
	});
}

function covers({ folder, takes, leaves }, path) {
	if (folder && !path.startsWith(`${folder}/`)) return false;
	const own = folder ? path.slice(folder.length + 1) : path;
	return takes.some((r) => r.test(own)) && !leaves.some((r) => r.test(own));
}

// What a dependency names: a path, tracked or not, or a package, or null where the tool did not find it or its
// name is not in form, which leaves its file out of the report. No import of a listed file is dropped.
function target(folder, dependency, tracked) {
	const { module, resolved, coreModule, couldNotResolve } = dependency ?? {};
	if (couldNotResolve || typeof module !== "string" || typeof resolved !== "string") return null;
	if (!coreModule) {
		const path = join(folder, resolved);
		if (tracked.has(path)) return path;
		// Anything that did not come from node_modules is a file of this tree, such as a generated client.
		if (/^[./]/.test(module) || !/(^|\/)node_modules\//.test(resolved)) return NAME.test(path) ? path : null;
	}
	if (!NAME.test(module)) return null;
	return coreModule ? module : module.split("/").slice(0, module.startsWith("@") ? 2 : 1).join("/");
}

// The options of a cruise, by their names in the schema, that leave imports or modules out of its JSON.
const DROPS = ["exclude", "includeOnly", "focus", "reaches", "affected", "collapse", "maxDepth", "skipAnalysisNotInRules"];
// A cached cruise may be an older answer, from a file under the project's node_modules.
const STALE = "cache";
const given = (v) => v !== undefined && v !== null && v !== false && v !== 0 && !(typeof v !== "number" && v !== true && Object.keys(v).length === 0);

function whole(used) {
	if (used?.tsPreCompilationDeps !== true && used?.tsPreCompilationDeps !== "specify") {
		throw new NotJudged("dependency-cruiser ran without tsPreCompilationDeps, so type imports are missing");
	}
	const drop = DROPS.find((name) => given(used[name]));
	if (drop !== undefined) throw new NotJudged(`dependency-cruiser ran with ${drop}, which leaves imports out`);
	if (![undefined, null, false].includes(used[STALE])) throw new NotJudged("dependency-cruiser ran with a cache, which may hand back an older answer");
	const systems = used.moduleSystems;
	if (systems !== undefined && !["es6", "cjs"].every((s) => list(systems).includes(s))) {
		throw new NotJudged("dependency-cruiser ran without es6 or cjs imports");
	}
}

// projectRules says the rules the cruise ran with are the project's own. Only those hold a layer.
function scripts({ folder, text, projectRules }, tracked, add, rules, unread) {
	const out = parsed(text, "dependency-cruiser");
	if (!Array.isArray(out?.modules) || typeof out.summary?.optionsUsed !== "object") {
		throw new NotJudged("dependency-cruiser's JSON is not in the form this reads");
	}
	whole(out.summary.optionsUsed);
	const own = projectRules === true ? out.summary.ruleSetUsed : undefined;
	if (own !== undefined && own !== null) rules.push({ folder, forbidding: forbidding(folder, own.forbidden) });
	else unread.push(folder);
	for (const one of out.modules) {
		const { source, dependencies, followable, matchesDoNotFollow, coreModule, couldNotResolve } = one ?? {};
		if (followable === false || matchesDoNotFollow || coreModule || couldNotResolve) continue;
		if (typeof source !== "string" || !Array.isArray(dependencies)) continue;
		const path = join(folder, source);
		if (!tracked.has(path) || !script(path)) continue;
		const to = dependencies.map((d) => target(folder, d, tracked));
		if (!to.includes(null)) add(path, to);
	}
}

// go list -json prints one object after another, each closed by a brace at the start of a line.
const objects = (text) =>
	text
		.split(/(?<=^\})/m)
		.filter((part) => part.trim())
		.map((part) => parsed(part, "go list"));

function golang(texts, root, tracked, add) {
	const packages = texts.flatMap(objects);
	const inTree = (dir) => (dir === root ? "" : typeof dir === "string" && dir.startsWith(`${root}/`) ? dir.slice(root.length + 1) : undefined);
	const filesOf = (p, keys) => keys.flatMap((k) => p[k] ?? []).map((f) => join(inTree(p.Dir), f)).filter((f) => tracked.has(f));
	// Lists of one package, as of two platforms, add up.
	const own = new Map();
	for (const p of packages.filter((p) => inTree(p.Dir) !== undefined)) {
		const { files } = own.get(p.ImportPath) ?? { files: [] };
		own.set(p.ImportPath, { folder: inTree(p.Dir) || ".", files: [...new Set([...files, ...filesOf(p, ["GoFiles", "CgoFiles"])])] });
	}
	// A package of the tree with no tracked file is named by its folder.
	const named = ({ folder, files }) => (files.length ? files : [folder]);
	for (const p of packages) {
		if (inTree(p.Dir) === undefined || p.Error || p.Incomplete) continue;
		for (const [keys, imported] of [
			[["GoFiles", "CgoFiles"], p.Imports],
			[["TestGoFiles"], p.TestImports],
			[["XTestGoFiles"], p.XTestImports],
		]) {
			const to = (imported ?? []).flatMap((name) => (own.has(name) ? named(own.get(name)) : [name]));
			const bad = to.some((name) => typeof name !== "string" || !NAME.test(name));
			if (!bad) for (const path of filesOf(p, keys)) add(path, to);
		}
	}
}

// commit: the one the tools ran at, and clean: true when the tree held nothing else; the judge holds commit to
// the one it judges. versions: {tool: version} of what ran. tracked: the tree's paths. root: the folder the tools ran on, as go list spells it. layers: the layer table.
// cruises: [{folder, text, projectRules}], one for each folder dependency-cruiser ran in ("" is the root). golists: the texts.
export function layerReport({ commit, clean, versions, tracked, root, layers = {}, options = {}, cruises = [], golists = [] }) {
	if (!/^([0-9a-f]{40}|[0-9a-f]{64})$/.test(commit) || clean !== true) throw new NotJudged("the report needs a commit and a clean tree");
	for (const [tool, ran] of [["dependency-cruiser", cruises], ["go", golists]]) {
		if (ran.length && !(typeof versions?.[tool] === "string" && versions[tool])) throw new NotJudged(`the report needs the version of ${tool}`);
	}
	const set = { ...DEFAULTS, ...options };
	const paths = new Set(tracked);
	const files = new Map();
	const add = (path, to) => files.set(path, [...new Set([...(files.get(path) ?? []), ...to])].sort());
	const rules = [];
	const unread = [];
	for (const cruise of cruises) scripts(cruise, paths, add, rules, unread);
	golang(golists, root, paths, add);
	const sources = tracked.filter((p) => set.sources.some((e) => p.endsWith(e)) && !dirname(p).split("/").some((part) => set.skipped.includes(part)));
	// No Go layer is held: what forbids an import there is not read.
	const held = Object.entries(layers).filter(([, patterns]) => {
		const mine = sources.filter(matcher(patterns));
		return mine.length > 0 && mine.every((path) => script(path) && rules.some((set) => set.forbidding.some((rule) => covers(rule, path))));
	});
	// With no rules of the project read, the report says nothing of layers.
	const layersHeld = rules.length ? { layers: held.map(([name]) => name).sort(), ...(unread.length ? { unread: unread.sort() } : {}) } : {};
	return { commit, clean, versions, ...layersHeld, files: Object.fromEntries([...files].sort(([a], [b]) => (a < b ? -1 : 1))) };
}
