// The rulebook's checks over a project's design values: its token file and its brand record.
// check(input) reads nothing but input: the runner reads the files.
import { NotJudged, openInput } from "./input.mjs";

const DEFAULTS = {
	modes: ["light", "dark"],
};

// The kinds a role may be; a fill is a ground and asks nothing itself.
const KINDS = ["border", "fill", "graphic", "ring", "status", "text"];

const own = (o, k) => Object.prototype.hasOwnProperty.call(o, k);

// The one file a place names. Where a file lies is never a default.
function place(x, name) {
	const named = [x.set[name] ?? []].flat();
	if (named.length !== 1) throw new NotJudged(`the place ${name} does not name one file`);
	return named[0];
}

function json(files, path) {
	if (!own(files, path)) throw new NotJudged(`${path} is not there`);
	const source = files[path];
	try {
		return JSON.parse(source);
	} catch {
		throw new NotJudged(`${path} is not JSON`);
	}
}

function lineOf(text, needle) {
	const at = text.indexOf(needle);
	return at < 0 ? 1 : text.slice(0, at).split("\n").length;
}

// A colour written in hex, as six small digits.
function hex(value) {
	const found = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(value);
	if (!found) return undefined;
	const digits = found[1].toLowerCase();
	return digits.length === 3 ? [...digits].map((d) => d + d).join("") : digits;
}

// Relative luminance and the contrast ratio (L1 + 0.05) / (L2 + 0.05) are WCAG 2.2's own definitions:
// https://www.w3.org/TR/WCAG22/#dfn-relative-luminance and #dfn-contrast-ratio
function luminance(value, name) {
	const digits = hex(value);
	if (!digits) throw new NotJudged(`${name} is ${value}, not a colour in hex`);
	const [r, g, b] = [0, 2, 4].map((i) => {
		const c = parseInt(digits.slice(i, i + 2), 16) / 255;
		return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
	});
	return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function tokenRoles(x) {
	const path = place(x, "tokens");
	const roles = json(x.files, path).roles;
	if (!roles) throw new NotJudged(`${path} holds no roles`);
	const odd = Object.entries(roles).filter(([, role]) => !KINDS.includes(role.kind));
	if (odd.length) x.skip(`${odd.map(([name, role]) => `${name} (${role.kind ?? "no kind"})`).join(", ")}: not one of the kinds ${KINDS.join(", ")}`);
	return { path, roles };
}

function modesOf(x) {
	const { modes } = x.set;
	if (!Array.isArray(modes) || !modes.length) throw new NotJudged("modes names no mode");
	return modes;
}

// Every text and status role says which roles it may sit on: the list the contrast check reads.
function grounds(x) {
	const { path, roles } = tokenRoles(x);
	const asked = Object.entries(roles).filter(([, role]) => ["status", "text"].includes(role.kind));
	if (asked.length === 0) throw new NotJudged(`${path} holds no text or status role`);
	for (const [name, role] of asked) {
		const line = lineOf(x.files[path], `"${name}"`);
		if (!Array.isArray(role.on) || role.on.length === 0) x.at(path, line, `${name} names no ground it may sit on`);
		else for (const on of role.on.filter((on) => !own(roles, on))) x.at(path, line, `${name} is on ${on}, which is no role`);
	}
}

// Every role has a value in every mode.
function everyMode(x) {
	const { path, roles } = tokenRoles(x);
	if (Object.keys(roles).length === 0) throw new NotJudged(`${path} holds no role`);
	const modes = modesOf(x);
	for (const [name, role] of Object.entries(roles)) {
		for (const mode of modes) {
			if (typeof role[mode] !== "string" || role[mode] === "") x.at(path, lineOf(x.files[path], `"${name}"`), `${name} has no value for ${mode}`);
		}
	}
}

// Every role of the given kinds against every ground it names, in every mode.
function contrast(x, kinds, floor) {
	const { path, roles } = tokenRoles(x);
	const modes = modesOf(x);
	const asked = Object.entries(roles).filter(([, role]) => kinds.includes(role.kind) && role.on?.length);
	if (asked.length === 0) throw new NotJudged(`${path} holds no ${kinds.join(" or ")} role with a ground`);
	const loose = Object.entries(roles).filter(([, role]) => kinds.includes(role.kind) && !role.on?.length);
	if (loose.length) x.skip(`${loose.map(([name]) => name).join(", ")}: no ground is named, so no contrast is computed`);
	for (const [name, role] of asked) {
		for (const on of role.on ?? []) {
			if (!roles[on]) throw new NotJudged(`${name} is on ${on}, which is no role`);
			for (const mode of modes) {
				const [a, b] = [luminance(role[mode], name), luminance(roles[on][mode], on)].sort((p, q) => q - p);
				const ratio = (a + 0.05) / (b + 0.05);
				if (role.large !== undefined && typeof role.large !== "boolean") throw new NotJudged(`${name}: large is not true or false`);
				const limit = floor(role);
				if (ratio < limit) x.at(path, lineOf(x.files[path], `"${name}"`), `${name} on ${on} in ${mode}: ${ratio.toFixed(2)} to 1, under ${limit}`);
			}
		}
	}
}

function brand(x) {
	const named = place(x, "brand");
	const record = json(x.files, named);
	const paths = Object.keys(record.files ?? {});
	if (paths.length === 0) throw new NotJudged(`${named} records no file`);
	return { named, record, paths };
}

function colours(x) {
	const { named, record, paths } = brand(x);
	const source = new Set((record.colours ?? []).map((c) => hex(c)));
	const drawn = paths.filter((p) => p.endsWith(".svg") && own(x.files, p));
	if (drawn.length === 0) throw new NotJudged(`${named} records no SVG file that is there`);
	for (const path of drawn) {
		x.files[path].split("\n").forEach((text, i) => {
			for (const m of text.matchAll(/(?:fill|stroke|stop-color)\s*[=:]\s*["']?\s*([#\w]+(?:\([^)]*\))?)/g)) {
				if (/^(none|currentColor|inherit|transparent|url.*)$/i.test(m[1])) continue;
				if (!source.has(hex(m[1]) ?? null)) x.at(path, i + 1, `${m[1]} is not a recorded source colour`);
			}
		});
	}
}

function hashes(x) {
	const { named, record, paths } = brand(x);
	for (const path of paths) {
		if (!own(x.files, path)) x.at(named, lineOf(x.files[named], `"${path}"`), `${path} is recorded and not there`);
		else if (x.digest(path) !== record.files[path]) x.at(path, 1, "the file does not match its recorded hash");
	}
}

export const ENTRIES = {
	"web-accessibility-15": (x) => contrast(x, ["border", "graphic", "ring"], () => 3),
	"web-tokens-8": (x) => contrast(x, ["text", "status"], (role) => (role.large ? 3 : 4.5)),
	"web-tokens-9": grounds,
	"web-tokens-18": everyMode,
	"web-content-8-colours": colours,
	"web-content-8-hashes": hashes,
};

export function check(input) {
	input = openInput(input);
	const findings = [];
	const notJudged = [];
	for (const { entry, options, places } of input.entries) {
		const run = ENTRIES[entry];
		if (!run) {
			notJudged.push({ entry, reason: "this checker has no such entry" });
			continue;
		}
		// An entry's name starts with its rule's id, and so does every message it writes.
		const rule = entry.split("-", 3).join(".");
		try {
			run({
				set: { ...DEFAULTS, ...options, ...places },
				files: input.files,
				digest: (path) => input.digest(path),
				at: (path, line, message) => findings.push({ entry, path, line, message: `${rule}: ${message}` }),
				skip: (reason) => notJudged.push({ entry, reason }),
			});
		} catch (e) {
			// A file of another shape than the entry reads costs that entry only.
			notJudged.push({ entry, reason: e instanceof NotJudged ? e.message : `the entry could not read a file: ${e.message}` });
		}
	}
	return { findings, notJudged };
}
