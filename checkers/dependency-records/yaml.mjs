// pnpm's YAML files, read by their indentation: maps, and the one list an entry asks for. A line in another form
// ends the entry. Nothing here is a YAML parser.
import { NotJudged } from "./read.mjs";

const KEY = /^\s*(?:'((?:[^']|'')*)'|"([^"\\]*)"|([^'"\s][^:]*(?::(?!\s|$)[^:]*)*)):(?:\s+(.*))?$/;

// A scalar without its quotes and its comment.
const scalar = (value) => {
	const quoted = /^(['"])(.*?)\1\s*(?:#.*)?$/.exec(value);
	return quoted ? quoted[2] : value.replace(/\s+#.*$/, "").trim();
};

// The maps of a text, with list items left out.
export function maps(text, path) {
	const root = Object.create(null);
	const open = [{ indent: -1, map: root }];
	let block;
	text.split("\n").forEach((line, i) => {
		const indent = line.search(/\S/);
		if (indent < 0 || line[indent] === "#") return;
		if (block !== undefined && indent > block) return;
		block = undefined;
		if (line.startsWith("- ", indent) || line.trim() === "-") return;
		if (/^---\s*$/.test(line) && i === 0) return;
		const found = KEY.exec(line.trimEnd());
		if (!found) throw new NotJudged(`${path}: line ${i + 1} is in a form this entry does not read`);
		const key = found[1]?.replaceAll("''", "'") ?? found[2] ?? found[3];
		const value = found[4];
		while (open.at(-1).indent >= indent) open.pop();
		if (value === undefined || value.startsWith("#")) {
			const map = Object.create(null);
			open.at(-1).map[key] = map;
			open.push({ indent, map });
		} else {
			if (/^[|>]/.test(value)) block = indent;
			open.at(-1).map[key] = scalar(value);
		}
	});
	return root;
}

const LOCKFILE_VERSION = "9.0";

export function lockFile(x, path) {
	const lock = maps(x.text(path), path);
	if (lock.lockfileVersion !== LOCKFILE_VERSION) throw new NotJudged(`${path} is of version ${lock.lockfileVersion}, not ${LOCKFILE_VERSION}`);
	return lock;
}

// The items of a top list of a text, each with its line: a block of "- " lines, or one [..] on the key's line.
export function topList(text, key, path) {
	const lines = text.split("\n");
	const head = new RegExp(`^(?:${key}|'${key}'|"${key}"):(.*)$`);
	const at = lines.findIndex((line) => head.test(line.trimEnd()));
	if (at < 0) {
		// Written where this reading does not see it, the list is not taken as empty.
		if (lines.some((line) => line.replace(/(^|\s)#.*$/, "").includes(key))) throw new NotJudged(`${path} writes ${key} in a form this entry does not read`);
		return [];
	}
	const rest = head.exec(lines[at].trimEnd())[1].trim().replace(/^#.*$/, "");
	const item = (value, line) => {
		const name = scalar(value.trim());
		if (!name || /^[&*{[|>]/.test(value.trim())) throw new NotJudged(`${path}: line ${line} of ${key} is in a form this entry does not read`);
		return { name, line };
	};
	if (rest) {
		const flow = /^\[(.*)\]\s*(?:#.*)?$/.exec(rest);
		if (!flow) throw new NotJudged(`${path} writes ${key} in a form this entry does not read`);
		return flow[1].split(",").filter((part) => part.trim()).map((part) => item(part, at + 1));
	}
	const out = [];
	for (let i = at + 1; i < lines.length; i++) {
		if (/^\s*(#.*)?$/.test(lines[i])) continue;
		const found = /^\s*-\s+(.*)$/.exec(lines[i].trimEnd());
		if (found) out.push(item(found[1], i + 1));
		else if (/^\S/.test(lines[i])) break;
		else throw new NotJudged(`${path}: line ${i + 1} of ${key} is in a form this entry does not read`);
	}
	return out;
}
