// The pairs of this repository's own checks. gragas proves none of them, since the plugin gives it no findings, so
// each binding of rulebook-checks is run here: its check is asked for its entry, with its options, over each side of
// its pair.
//   node checkers/rulebook-checks/test/pairs-run.mjs              every binding of the rulebook
//   node checkers/rulebook-checks/test/pairs-run.mjs <folder>     one rule's folder, named by the rule's id:
//                                                                 binding.json, pairs/<n>/, a new place in place.json
// One line a pair: "ran <rule> <pair> <entry>", or "red <rule> <pair> <entry>: <why>". It ends with 1 where a line
// is red, or where no binding was read.
import { createHash } from "node:crypto";
import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import { basename, join, relative, resolve, sep } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { isDeepStrictEqual } from "node:util";
import { asRunner } from "../../runner-input.mjs";
import { PAIR_COMMIT, wellFormed } from "../rules.mjs";

const repository = fileURLToPath(new URL("../../..", import.meta.url));
// The day every check is given, so that a pair says the same on any day. A pair's dates are written around it.
const TODAY = "2026-06-01";

// A release takes no node_modules folder, so a pair keeps those files under installed/.
export function read(dir) {
	const files = {};
	for (const e of readdirSync(dir, { recursive: true, withFileTypes: true })) {
		if (!e.isFile()) continue;
		const at = join(e.parentPath, e.name);
		files[relative(dir, at).split(sep).join("/").replace(/^installed\//, "node_modules/")] = readFileSync(at, "utf8");
	}
	return files;
}

const jsonl = (path) => (existsSync(path) ? readFileSync(path, "utf8").split("\n").filter((line) => line.trim() !== "").map((line) => JSON.parse(line)) : []);
const isObject = (value) => typeof value === "object" && value !== null && !Array.isArray(value);

// Every binding of the tool in the rulebook, whatever its rule's status, with the folder of its pair.
function ofBook(root) {
	const book = join(root, "rulebook");
	const out = [];
	for (const at of readdirSync(book, { recursive: true }).sort()) {
		if (!at.endsWith(".jsonl") || basename(join(at, "..")) !== "rules") continue;
		for (const rule of jsonl(join(book, at))) {
			for (const binding of rule.bindings ?? []) {
				if (binding.tool === "rulebook-checks") out.push({ rule: rule.id, binding, pairs: join(book, "pairs", rule.id) });
			}
		}
	}
	return out;
}

function ofFolder(folder) {
	const held = JSON.parse(readFileSync(join(folder, "binding.json"), "utf8"));
	return [held.bindings ?? held].flat().filter((binding) => binding.tool === "rulebook-checks").map((binding) => ({ rule: basename(folder), binding, pairs: join(folder, "pairs") }));
}

// The binding's options with each spot its fills names filled with the place's example, as a proof run fills it.
function filled({ options = {}, fills = {} }, places) {
	const out = structuredClone(options);
	for (const [at, named] of Object.entries(fills)) {
		const not = named.startsWith("!");
		const [id, group] = named.slice(not ? 1 : 0).split(".");
		const place = places.get(id);
		if (!place) throw new Error(`fills ${at} names the place ${id}, which no place.json and not places.jsonl has`);
		if (not && !place.exempts) throw new Error(`fills ${at} excludes the place ${id}, which exempts nothing`);
		const example = group === undefined ? place.example : place.example?.[group];
		const values = [example ?? []].flat().map((value) => (not ? `!${value}` : value));
		if (values.length === 0 || (place.one && values.length > 1)) throw new Error(`fills ${at}: the example of ${named} is not ${place.one ? "one value" : "a list of values"}`);
		const steps = at.split("/").slice(1).map((step) => step.replaceAll("~1", "/").replaceAll("~0", "~"));
		const last = steps.pop();
		const map = steps.reduce((held, step) => held?.[step], out);
		if (!isObject(map) || map[last] !== null) throw new Error(`fills ${at} names no option that is null: this run fills a whole option or a key of a mapping`);
		map[last] = place.one ? values[0] : values;
	}
	return out;
}

// The made files the options name, taken out of a side's files, as the runner gives them to a check.
function madeFrom(named, files) {
	const tracked = { ...files };
	const one = (path) => {
		delete tracked[path];
		const text = files[path];
		return { path, sha256: createHash("sha256").update(text).digest("hex"), bytes: Buffer.byteLength(text), text };
	};
	const made = {};
	for (const [name, path] of Object.entries(named)) {
		const below = path.endsWith("/") ? Object.keys(files).filter((file) => file.startsWith(path)).sort() : Object.hasOwn(files, path) ? [path] : [];
		if (below.length === 0) throw new Error(`made.${name}: ${path} is not there`);
		made[name] = path.endsWith("/") ? { path, files: below.map(one) } : one(path);
	}
	return { made, tracked };
}

// A folder side is the project: after/ on the base before/ where it has them, and else the folder itself.
function folderSide(dir, name) {
	const [before, after] = ["before", "after"].map((part) => join(dir, part));
	if (existsSync(before) !== existsSync(after)) throw new Error(`the ${name} side holds only one of before/ and after/`);
	const stray = existsSync(after) ? readdirSync(dir).find((held) => held !== "before" && held !== "after") : undefined;
	if (stray !== undefined) throw new Error(`the ${name} side holds ${stray} beside before/ and after/, which would not be read`);
	const side = existsSync(after) ? { files: read(after), before: read(before) } : { files: read(dir) };
	if (Object.keys(side.files).length === 0) throw new Error(`the ${name} side is missing`);
	return side;
}

// The good sides and the bad sides of a pair: a folder each, or one file each, which lies at pair_path.
function sidesOf(pair, pairPath) {
	const names = existsSync(pair) ? readdirSync(pair).sort() : [];
	const stray = names.find((name) => !/^(good|bad)(-\d+)?(\.|$)/.test(name));
	if (stray !== undefined) throw new Error(`the pair holds ${stray}, which is no good and no bad side`);
	const sides = (kind) => {
		const found = names.filter((name) => name.split(/[-.]/)[0] === kind);
		if (found.length === 0) throw new Error(`the ${kind} side is missing`);
		return found.map((name) => {
			const at = join(pair, name);
			return { name, ...(statSync(at).isDirectory() ? folderSide(at, name) : { files: { [pairPath]: readFileSync(at, "utf8") } }) };
		});
	};
	return { good: sides("good"), bad: sides("bad") };
}

async function ask(root, entry, options, { files, before }) {
	const [checker, part] = entry.split("/");
	const { check } = await import(pathToFileURL(join(root, "checkers", checker, "check.mjs")).href);
	const { places = {}, made: named = {}, about, ...rest } = options;
	const now = madeFrom(named, files);
	const base = before === undefined ? {} : { baseOptions: rest, basePlaces: places };
	const asked = { entry: part, options: { ...rest, today: TODAY }, places, made: now.made, ...base };
	const tree = before === undefined ? undefined : Object.fromEntries(Object.entries(before).filter(([path]) => Object.hasOwn(now.tracked, path) || !Object.hasOwn(files, path)));
	const answer = await check(asRunner({ entries: [asked], commit: PAIR_COMMIT, files: now.tracked, ...(tree && { before: tree }) }));
	if (!wellFormed(answer, part)) throw new Error("the check gave an answer of another form");
	return answer;
}

// What is wrong with one binding's pair, "" for nothing.
async function fault(root, { binding, pairs }, places) {
	const { entry, pair, pair_path: pairPath } = binding;
	if (!Number.isInteger(pair) || !pairPath) return "the binding has no pair and pair_path";
	if (!existsSync(join(pairs, String(pair)))) return `it has no pair ${pair}`;
	const options = filled(binding, places);
	const { good, bad } = sidesOf(join(pairs, String(pair)), pairPath);
	for (const side of [...good, ...bad]) {
		const { findings, notJudged } = await ask(root, entry, options, side);
		if (notJudged.length > 0) return `the ${side.name} side is not judged: ${notJudged[0].reason}`;
		const [first] = findings;
		if (good.includes(side)) {
			if (first) return `the ${side.name} side has a finding at ${first.path}: ${first.message}`;
		} else if (!findings.some(({ path }) => path === pairPath || path.startsWith(`${pairPath}/`))) {
			return `the ${side.name} side has no finding at ${pairPath}${first ? `, but one at ${first.path}` : ""}`;
		}
	}
	return "";
}

// The place.json of every rule folder, and of the folder asked for: a place that two rules read is one row, in one of them.
function placeFiles(root, folder) {
	const checkers = join(root, "checkers");
	const folders = readdirSync(checkers).flatMap((checker) => {
		const at = join(checkers, checker, "bindings");
		return existsSync(at) ? readdirSync(at).sort().map((rule) => join(at, rule)) : [];
	});
	return [...new Set([...folders, ...(folder ? [folder] : [])])].map((at) => join(at, "place.json")).filter((file) => existsSync(file));
}

export async function run({ folder, root = repository } = {}) {
	const places = new Map();
	for (const file of [join(root, "rulebook", "places.jsonl"), ...placeFiles(root, folder)]) {
		for (const place of file.endsWith(".jsonl") ? jsonl(file) : [JSON.parse(readFileSync(file, "utf8"))].flat()) {
			// A folder's row stays when the rulebook has taken it, as long as the two say the same.
			if (places.has(place.place_id) && !isDeepStrictEqual(places.get(place.place_id), place)) throw new Error(`${file}: the place ${place.place_id} is there twice, in two forms`);
			places.set(place.place_id, place);
		}
	}
	const bindings = folder ? ofFolder(folder) : ofBook(root);
	const lines = [];
	let red = 0;
	for (const one of bindings) {
		let why;
		try {
			why = await fault(root, one, places);
		} catch (e) {
			why = String(e?.message);
		}
		const said = `${one.rule} ${one.binding.pair ?? "-"} ${one.binding.entry}`;
		if (why !== "") red++;
		lines.push(why === "" ? `ran ${said}` : `red ${said}: ${why.replace(/\s+/g, " ")}`);
	}
	if (bindings.length === 0) {
		red++;
		lines.push("red: no binding of rulebook-checks was read");
	}
	return { lines, red };
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
	const { lines, red } = await run({ folder: process.argv[2] && resolve(process.argv[2]) });
	for (const line of lines) console.log(line);
	process.exitCode = red > 0 ? 1 : 0;
}
