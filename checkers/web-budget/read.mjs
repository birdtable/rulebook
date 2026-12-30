// What the checks over a project's own files share: how an entry is run, and how its files are read.
// Nothing here reads a disk or starts a program.

import { NotJudged, openInput, renamed, unlike } from "./input.mjs";

export { NotJudged };

export const own = (o, k) => Object.prototype.hasOwnProperty.call(o, k);

// The line of a text a record's value first stands on.
export function lineOf(text, needle) {
	const at = text.indexOf(needle);
	return at < 0 ? 1 : text.slice(0, at).split("\n").length;
}

// The records of now that the base lacks, each known by its identity alone, as often as it stands.
export function fresh(now, old, identity) {
	const left = new Map();
	for (const record of old) {
		const key = JSON.stringify(identity(record));
		left.set(key, (left.get(key) ?? 0) + 1);
	}
	return now.filter((record) => {
		const key = JSON.stringify(identity(record));
		if (!left.get(key)) return true;
		left.set(key, left.get(key) - 1);
		return false;
	});
}

export function isDate(value) {
	if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
	const at = new Date(value);
	return !Number.isNaN(at.getTime()) && at.toISOString().startsWith(value);
}

// A run of one entry: its places and options, the files, and a way to report.
function context(input, options, places, defaults, entry, found, skipped, had, was, notes) {
	// A place or an option the program has not filled leaves the entry unjudged.
	const set = new Proxy({ ...defaults, ...options, ...places }, {
		get(all, key) {
			if (all[key] === undefined) throw new NotJudged(`${String(key)} is not filled`);
			return all[key];
		},
	});
	const text = (path, files = input.files) => {
		if (!own(files, path)) throw new NotJudged(`${path} is not there`);
		return files[path];
	};
	const json = (path, files) => {
		const source = text(path, files);
		try {
			return JSON.parse(source);
		} catch {
			throw new NotJudged(`${path} is not JSON`);
		}
	};
	const base = () => {
		if (input.before === undefined) throw new NotJudged("there is no merge base");
		return input.before;
	};
	// The list of records under a top key of a JSON file.
	const rows = (path, key, files) => {
		const list = json(path, files)?.[key];
		if (!Array.isArray(list) || !list.every((row) => row !== null && typeof row === "object" && !Array.isArray(row))) {
			throw new NotJudged(`${path} holds no list \`${key}\` of records`);
		}
		return list;
	};
	const today = () => {
		if (!isDate(set.today)) throw new NotJudged("today is not a date");
		return set.today;
	};
	return {
		set,
		files: input.files,
		base,
		// The entry's places and options at the merge base: null where they can't be known.
		had,
		was,
		// Says each of these places that the settings at the merge base name and these name no more.
		moved: (...keys) => {
			for (const key of keys) {
				const reason = renamed(had, key, set[key]);
				if (reason) skipped.push({ entry, reason });
			}
		},
		// Why the file of the place `key` can't be compared with the base's, or nothing where it can.
		compare: (key, path = set[key]) => {
			const { why, note } = unlike(input.files, base(), had, key, set[key], path);
			if (note && !notes.some((n) => n.entry === entry && n.message === note)) notes.push({ entry, message: note });
			return why;
		},
		text,
		json,
		rows,
		today,
		// The digests of a file now and at the base, to tell equal files with no text.
		digest: (path) => input.digest(path),
		// The paths that are submodules, which have no digest.
		submodules: input.submodules,
		baseSubmodules: () => input.base?.submodules ?? [],
		baseDigest: (path) => {
			base();
			return input.base.digest(path);
		},
		// The line of a record, by one of its values.
		line: (path, value) => lineOf(text(path), JSON.stringify(value)),
		// An input with nothing in it is not judged, and never passes.
		some: (list, what) => {
			if (!list.length) throw new NotJudged(`${what} holds nothing to judge`);
			return list;
		},
		skip: (reason) => skipped.push({ entry, reason }),
		at: (path, line, message) => found.push({ entry, path, line, message }),
	};
}

/**
 * input: {entries: [{entry, options?, places?}], files: {path: text}, base?: {files}} and the rest
 * input.mjs names. With no base there is no merge base; a path the base lacks is a new file.
 */
export function run(entries, input, defaults = {}) {
	input = openInput(input);
	const findings = [];
	const notJudged = [];
	const notes = [];
	for (const { entry, options, places, basePlaces, baseOptions } of input.entries) {
		if (!own(entries, entry)) {
			notJudged.push({ entry, reason: "no such entry" });
			continue;
		}
		const found = [];
		const skipped = [];
		try {
			entries[entry](context(input, options, places, defaults, entry, found, skipped, basePlaces, baseOptions, notes));
			findings.push(...found);
			notJudged.push(...skipped);
		} catch (error) {
			// Whatever a file of an unexpected shape throws costs its own entry alone.
			const shape = error instanceof NotJudged ? "" : "a file is not of the expected shape: ";
			notJudged.push({ entry, reason: `${shape}${error.message}` });
		}
	}
	return { findings, notJudged, ...(notes.length ? { notes } : {}) };
}
