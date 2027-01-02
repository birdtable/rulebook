// The rulebook's checks of the records a project keeps of what was measured and piloted: a gate's cost, a shape
// rule's hit rates and a rule pack's pilot list. check(input) reads nothing but input.
import { NotJudged, openInput } from "./input.mjs";

const own = (o, k) => Object.prototype.hasOwnProperty.call(o, k);
const object = (v) => typeof v === "object" && v !== null && !Array.isArray(v);
const filled = (v) => typeof v === "string" && v.trim() !== "";
const count = (v) => Number.isFinite(v) && v >= 0;

function json(files, path) {
	if (!own(files, path)) throw new NotJudged(`${path} is not there`);
	const text = files[path];
	try {
		return JSON.parse(text);
	} catch {
		throw new NotJudged(`${path} is not JSON`);
	}
}

// The list a file holds under one key.
function records(x, path, key) {
	const list = json(x.files, path)?.[key];
	if (!Array.isArray(list) || !list.every(object)) throw new NotJudged(`${path} holds no list \`${key}\` of records`);
	return list;
}

// Nothing to judge is not a pass.
function some(list, what) {
	if (!list.length) throw new NotJudged(what);
	return list;
}

// The registry's rows that `take` picks. A retired row owes nothing.
function rows(x, take, what) {
	const path = x.set.registry;
	const all = records(x, path, "rules").filter((row) => row.status !== "retired" && take(row));
	return some(all, `${path} holds no row ${what}`).filter((row) => {
		if (!filled(row.id)) x.skip(`${path} holds a row ${what} with no id`);
		return filled(row.id);
	});
}

// Each row's lines of one kind in the measures file. A row with none is not judged, and is no finding.
function measured(x, picked, kind, faults) {
	const path = x.set.measures;
	const lines = records(x, path, "measures").filter((line) => line.kind === kind);
	for (const { id } of picked) {
		const held = lines.filter((line) => line.check === id);
		if (!held.length) x.skip(`${path} holds no ${kind} line for ${id}`);
		for (const line of held) for (const fault of faults(line)) x.at(path, JSON.stringify(id), `the ${kind} line of ${id} ${fault}`);
	}
}

function costFaults({ workload, inputs, seconds, load }) {
	return [
		!filled(workload) && "names no workload",
		!(Number.isFinite(inputs) && inputs > 0) && "has no input count above zero",
		!count(seconds) && "has no seconds",
		!(count(load) || filled(load)) && "has no load",
	].filter(Boolean);
}

const RATES = ["false_positive", "false_negative"];

function hitsFaults(line) {
	return [
		!filled(line.hit) && "names no planted hit",
		!filled(line.control) && "names no clean control",
		...RATES.map((rate) => !(count(line[rate]) && line[rate] <= 1) && `has no ${rate} rate from 0 to 1`),
		RATES.some((rate) => line[rate] === 0) && !filled(line.known) && "has a zero rate and names no known positive the search found",
	].filter(Boolean);
}

const DAY = /^\d{4}-\d{2}-\d{2}$/;

function listFaults({ project, checks, signed_by, signed_on }) {
	const ran = Array.isArray(checks) ? checks : [];
	return [
		!filled(project) && "names no first project",
		!ran.length && "holds no check",
		...ran.map((one, i) => !(filled(one?.check) && filled(one?.result)) && `has no ${filled(one?.check) ? `result for ${one.check}` : `name for check ${i + 1}`}`),
		!filled(signed_by) && "is signed by nobody",
		!(filled(signed_on) && DAY.test(signed_on)) && "has no day of signing as YYYY-MM-DD",
	].filter(Boolean);
}

export const ENTRIES = {
	"gates-command-9": (x) => measured(x, rows(x, (row) => row.tier !== undefined, "with a `tier`"), "cost", costFaults),
	"gates-plants-14": (x) => measured(x, rows(x, (row) => row.shape === true, "with `shape: true`"), "hits", hitsFaults),
	"gates-registry-10": (x) => {
		const packs = some([x.set.packs].flat(), "the list packs holds nothing to judge");
		const path = x.set.pilots;
		const lists = records(x, path, "pilots");
		for (const file of packs) {
			let name;
			try {
				name = json(x.files, file)?.pack;
				if (!filled(name)) throw new NotJudged(`${file} names no pack`);
			} catch (e) {
				if (!(e instanceof NotJudged)) throw e;
				x.skip(e.message);
				continue;
			}
			const held = lists.filter((list) => list.pack === name);
			if (!held.length) x.at(file, undefined, `the pack ${name} has no pilot list in ${path}`);
			for (const list of held) for (const fault of listFaults(list)) x.at(path, JSON.stringify(name), `the pilot list of ${name} ${fault}`);
		}
	},
};

function lineOf(text, needle) {
	const at = text.indexOf(needle);
	return at < 0 ? 1 : text.slice(0, at).split("\n").length;
}

function context(input, places, found, unjudged, entry) {
	// A place the program has not filled leaves the entry unjudged.
	const set = new Proxy({ ...places }, {
		get(all, key) {
			if (all[key] === undefined) throw new NotJudged(`the place ${String(key)} is not filled`);
			return all[key];
		},
	});
	return {
		set,
		files: input.files,
		skip: (reason) => unjudged.push({ entry, reason }),
		at(path, needle, message) {
			const line = needle ? lineOf(input.files[path], needle) : 1;
			found.push({ entry, path, line, message });
		},
	};
}

export function check(input) {
	input = openInput(input);
	const findings = [];
	const notJudged = [];
	for (const { entry, places } of input.entries) {
		if (!own(ENTRIES, entry)) {
			notJudged.push({ entry, reason: "no such entry" });
			continue;
		}
		const found = [];
		try {
			ENTRIES[entry](context(input, places, found, notJudged, entry));
			findings.push(...found);
		} catch (e) {
			// One entry's broken file does not take the others' findings with it.
			notJudged.push({ entry, reason: e instanceof NotJudged ? e.message : `its files are not in the form it reads (${e.message})` });
		}
	}
	return { findings, notJudged };
}
