// The rulebook's checks that a web program's budgets only shrink. check(input) reads nothing but input.
import { fresh, lineOf, NotJudged, own, run } from "./read.mjs";

const UNITS = { b: 1, kb: 1e3, mb: 1e6, kib: 1024, mib: 1024 ** 2 };

// A byte limit of size-limit's file, in bytes.
function bytes(limit, path) {
	const [, number, unit] = /^\s*(\d+(?:\.\d+)?)\s*([a-z]+)\s*$/i.exec(String(limit)) ?? [];
	const size = UNITS[unit?.toLowerCase()];
	if (!size) throw new NotJudged(`${path} holds the limit ${limit}, which is not a byte size`);
	return Number(number) * size;
}

function limits(x, path, files) {
	const list = x.json(path, files);
	if (!Array.isArray(list)) throw new NotJudged(`${path} is not a list of limits`);
	return new Map(list.filter((e) => e.limit !== undefined).map((e) => [e.name ?? String(e.path), e.limit]));
}

const isObject = (v) => v !== null && typeof v === "object" && !Array.isArray(v);

function dependencies(x, files) {
	const manifest = x.json(x.set.manifest, files);
	const held = manifest?.dependencies ?? {};
	if (!isObject(manifest) || !isObject(held)) throw new NotJudged(`${x.set.manifest} holds no object of dependencies`);
	return Object.keys(held);
}

// With no file at the merge base, or a renamed one, there is nothing to shrink from.
const absent = (path) => new NotJudged(`${path} is not in the merge base`);

// A list of allowed texts. An empty text is in every message, so it is refused.
function allowed(x, path, files) {
	const list = x.json(path, files);
	if (!Array.isArray(list) || !list.every((e) => typeof e === "string" && e.trim() !== "")) {
		throw new NotJudged(`${path} is not a list of texts, none empty`);
	}
	return list;
}

// Settings that name another file at the merge base leave the two ends unlike.
function sameSettings(x, key, path) {
	const why = x.compare(key, path);
	if (why) throw new NotJudged(why);
}

export const ENTRIES = {
	"allowed-list-shrinks": (x) => {
		const before = x.base();
		for (const path of x.some([x.set.lists].flat(), "the allowed lists")) {
			const now = allowed(x, path);
			if (!own(before, path)) {
				x.skip(absent(path).message);
				continue;
			}
			sameSettings(x, "lists", path);
			for (const entry of fresh(now, allowed(x, path, before), (e) => e)) {
				x.at(path, lineOf(x.text(path), JSON.stringify(entry)), `added: ${entry}: the list only shrinks`);
			}
		}
	},
	"byte-budget-shrinks": (x) => {
		const before = x.base();
		const path = x.set.limits;
		const now = limits(x, path);
		if (!own(before, path)) throw absent(path);
		sameSettings(x, "limits", path);
		const was = limits(x, path, before);
		// Judged while either side holds a limit, so that removing every one is found.
		x.some([...now, ...was], path);
		for (const [name, limit] of now) {
			if (was.has(name)) continue;
			try {
				bytes(limit, path);
			} catch (error) {
				x.skip(error.message);
			}
		}
		for (const [name, limit] of was) {
			const line = () => lineOf(x.text(path), JSON.stringify(name));
			if (!now.has(name)) x.at(path, 1, `${name} is gone, its limit was ${limit}: a budget only shrinks`);
			else if (bytes(now.get(name), path) > bytes(limit, path)) x.at(path, line(), `${name} rose from ${limit} to ${now.get(name)}: a budget only shrinks`);
		}
	},
	"dependency-count-shrinks": (x) => {
		const before = x.base();
		const path = x.set.manifest;
		const now = dependencies(x);
		const was = own(before, path) ? dependencies(x, before).length : 0;
		if (!was && !now.length) throw new NotJudged(`${path} holds no dependency, before or now`);
		if (!own(before, path)) throw absent(path);
		sameSettings(x, "manifest", path);
		if (now.length > was) x.at(path, lineOf(x.text(path), '"dependencies"'), `${now.length} direct dependencies, ${was} before: the list only shrinks`);
	},
	"banned-present-shrinks": (x) => {
		const before = x.base();
		const path = x.set.manifest;
		const banned = x.json(x.set.banned);
		if (!Array.isArray(banned) || !banned.every((name) => typeof name === "string" && name !== "")) throw new NotJudged(`${x.set.banned} is not a list of names`);
		x.some(banned, x.set.banned);
		const now = dependencies(x);
		const had = new Set(own(before, path) ? dependencies(x, before) : []);
		if (!had.size && !now.length) throw new NotJudged(`${path} holds no dependency, before or now`);
		if (!own(before, path)) throw absent(path);
		sameSettings(x, "manifest", path);
		for (const name of now) {
			if (banned.includes(name) && !had.has(name)) x.at(path, lineOf(x.text(path), JSON.stringify(name)), `${name}: banned and newly present: use what replaces it`);
		}
	},
};

export const check = (input) => run(ENTRIES, input);
