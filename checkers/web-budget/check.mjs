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

function dependencies(x, files, parts = ["dependencies"]) {
	const manifest = x.json(x.set.manifest, files);
	return parts.flatMap((part) => {
		const held = manifest?.[part] ?? {};
		if (!isObject(manifest) || !isObject(held)) throw new NotJudged(`${x.set.manifest} holds no object of ${part}`);
		return Object.keys(held);
	});
}

// An optional dependency is installed too.
const SHIPPED = ["dependencies", "optionalDependencies"];


// A list of allowed texts. An empty text is in every message, so it is refused.
function allowed(x, path, files) {
	const list = x.json(path, files);
	if (!Array.isArray(list) || !list.every((e) => typeof e === "string" && e.trim() !== "")) {
		throw new NotJudged(`${path} is not a list of texts, none empty`);
	}
	return list;
}

// Why the file can't be compared with the base's is thrown; false where the base has none to compare with.
function atBase(x, before, key, path) {
	const why = x.compare(key, path);
	if (why) throw new NotJudged(why);
	return own(before, path);
}

export const ENTRIES = {
	"allowed-list-shrinks": (x) => {
		const before = x.base();
		for (const path of x.some([x.set.lists].flat(), "the allowed lists")) {
			const now = allowed(x, path);
			const why = x.compare("lists", path);
			if (why) x.skip(why);
			if (why || !own(before, path)) continue;
			for (const entry of fresh(now, allowed(x, path, before), (e) => e)) {
				x.at(path, lineOf(x.text(path), JSON.stringify(entry)), `added: ${entry}: the list only shrinks`);
			}
		}
	},
	"byte-budget-shrinks": (x) => {
		const before = x.base();
		const path = x.set.limits;
		const now = limits(x, path);
		const was = atBase(x, before, "limits", path) ? limits(x, path, before) : new Map();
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
		const now = dependencies(x, x.files, SHIPPED);
		const was = own(before, path) ? dependencies(x, before, SHIPPED).length : 0;
		if (!was && !now.length) throw new NotJudged(`${path} holds no dependency, before or now`);
		if (!atBase(x, before, "manifest", path)) return;
		if (now.length > was) x.at(path, lineOf(x.text(path), '"dependencies"'), `${now.length} direct dependencies, ${was} before: the list only shrinks`);
	},
	"banned-present-shrinks": (x) => {
		const before = x.base();
		const path = x.set.manifest;
		const banned = x.json(x.set.banned);
		if (!Array.isArray(banned) || !banned.every((name) => typeof name === "string" && name !== "")) throw new NotJudged(`${x.set.banned} is not a list of names`);
		const now = dependencies(x, x.files, SHIPPED);
		const had = new Set(own(before, path) ? dependencies(x, before, SHIPPED) : []);
		// A name this change takes off the list, as it brings the package in, is not judged.
		x.moved("banned");
		if (own(before, x.set.banned)) {
			const listed = x.json(x.set.banned, before);
			if (!Array.isArray(listed)) throw new NotJudged(`${x.set.banned} at the merge base is not a list of names`);
			for (const name of now) {
				if (listed.includes(name) && !banned.includes(name) && !had.has(name)) x.skip(`${name} is newly present, and ${x.set.banned} names it no more`);
			}
		}
		x.some(banned, x.set.banned);
		if (!had.size && !now.length) throw new NotJudged(`${path} holds no dependency, before or now`);
		// Without the base's manifest every dependency is new; a moved one is still not judged.
		atBase(x, before, "manifest", path);
		for (const name of now) {
			if (banned.includes(name) && !had.has(name)) x.at(path, lineOf(x.text(path), JSON.stringify(name)), `${name}: banned and newly present: use what replaces it`);
		}
	},
};

export const check = (input) => run(ENTRIES, input);
