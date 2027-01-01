// The rulebook's checks over a project's documents and the files they name.
// check(input) reads nothing but input: the runner reads the files and fills `before`.
import { posix } from "node:path";
import { blobs, maybeMoved, NotJudged, openInput, renamed, scanned, unlike } from "./input.mjs";

// Rule data an option may replace. Where files lie is never a default: it is a place.
const DEFAULTS = {
	statuses: ["open", "closed", "done"],
	types: ["decision", "design", "how-to", "note", "record", "reference"],
	working: ["epic", "handover", "run-notes"],
	gone: ["is gone", "are gone", "was removed", "were removed", "was deleted", "no longer exists"],
	// Folders a build or an install writes, and files that tell what was: a path or a version there is not one of now.
	built: ["build", "coverage", "dist", "node_modules", "out", "target", "vendor"],
	history: ["CHANGELOG.md"],
	readmeKinds: {
		package: ["What it is", "Exports", "Imports", "Tests"],
		folder: ["What is here", "How to run", "Rules"],
		product: ["What it is", "Install", "Getting started", "Commands", "Limits", "Where things live", "Documentation", "Contributing"],
	},
};

const DASH = "\u2014";

const own = (files, path) => Object.hasOwn(files, path);

function read(files, path) {
	if (!own(files, path)) throw new NotJudged(`${path} is not there`);
	return files[path];
}

function glob(pattern) {
	const source = pattern.replace(/\*\*\/|\*\*|\*|[.+?^${}()|[\]\\]/g, (m) =>
		m === "**/" ? "(?:.*/)?" : m === "**" ? ".*" : m === "*" ? "[^/]*" : `\\${m}`,
	);
	return new RegExp(`^${source}$`);
}

function words(value, path) {
	if (!Array.isArray(value) || !value.every((v) => typeof v === "string" && v !== "")) throw new NotJudged(`${path} is not a list of words`);
	return value;
}

// Every list read as records is JSON.
function list(files, path) {
	return words(parse(read(files, path), path), path);
}

function lists(files, path) {
	const map = parse(read(files, path), path);
	if (!map || typeof map !== "object" || Array.isArray(map)) throw new NotJudged(`${path} is not a map of lists`);
	return Object.fromEntries(Object.entries(map).map(([key, value]) => [key, words(value, path)]));
}

function parse(text, path) {
	try {
		return JSON.parse(text);
	} catch {
		throw new NotJudged(`${path} is not JSON`);
	}
}

// The line a record stands on.
function lineOf(text, record) {
	return text.slice(0, Math.max(text.indexOf(JSON.stringify(record)), 0)).split("\n").length;
}

// The header of a document: front matter, or a "Status: x. Type: y." line.
function header(text) {
	const out = {};
	const front = /^---\n([\s\S]*?)\n---(\n|$)/.exec(text);
	if (front) {
		for (const l of front[1].split("\n")) {
			const row = /^([\w-]+):\s*(.*?)\s*$/.exec(l);
			if (row) out[row[1].toLowerCase()] = row[2];
		}
		return out;
	}
	const line = text.split("\n").find((l) => /^Status:/.test(l));
	if (!line) return undefined;
	for (const [, key, value] of line.matchAll(/(Status|Type|Version|Date|As of):? (.+?)(?=\.(?:\s|$))/g)) {
		out[key === "As of" || key === "Date" ? "as_of" : key.toLowerCase()] = value;
	}
	return out;
}

// Lines outside fenced blocks, with their numbers.
function prose(text) {
	let fenced = false;
	const out = [];
	text.split("\n").forEach((line, i) => {
		if (/^\s*(```|~~~)/.test(line)) fenced = !fenced;
		else if (!fenced) out.push({ line, n: i + 1 });
	});
	return out;
}

const bare = (line) => line.replace(/`[^`]*`/g, "").replace(/\]\([^)]*\)/g, "]");
const headings = (text) => prose(text).flatMap(({ line, n }) => {
	const h = /^(#{1,6})\s+(.*?)\s*$/.exec(line);
	return h ? [{ level: h[1].length, text: h[2], n }] : [];
});
const generated = (text) => /generated.*do not edit/i.test(text.split("\n").slice(0, 3).join("\n"));

// Whether `wanted` stands in `got` in its order.
function inOrder(wanted, got) {
	let i = 0;
	for (const g of got) if (g === wanted[i]) i++;
	return i === wanted.length;
}

function context(input, options, places, found, entry, skipped, had, notes) {
	const set = { ...DEFAULTS, ...options };
	for (const name of ["statuses", "types", "working", "gone"]) words(set[name], `the option ${name}`);
	const place = (name) => {
		const value = places?.[name];
		if (value === undefined || value.length === 0) throw new NotJudged(`the place ${name} is not filled`);
		return [value].flat();
	};
	const files = input.files;
	const paths = Object.keys(files).sort();
	// A place an entry takes one of: a second is refused, never passed over.
	const one = (name) => {
		const all = place(name);
		if (all.length > 1) throw new NotJudged(`the place ${name} names ${all.join(" and ")}, not one`);
		return all[0];
	};
	const some = (items, what) => {
		if (!items.length) throw new NotJudged(what);
		return items;
	};
	const skip = (reason) => skipped.add(reason);
	// Why the file of the place `key` can't be compared with the base's, or nothing where it can.
	const compare = (key, path) => {
		const { why, note } = unlike(files, input.before, had, key, place(key), path);
		if (note && !notes.some((n) => n.entry === entry && n.message === note)) notes.push({ entry, message: note });
		return why;
	};
	// A pattern of a place that matches nothing is said, so the others do not stand for it.
	const under = (name, among = paths) => {
		for (const pattern of place(name)) if (!among.some((p) => glob(pattern).test(p))) skip(`the place ${name}: ${pattern} matches nothing`);
		const patterns = place(name).map(glob);
		return among.filter((p) => patterns.some((g) => g.test(p)));
	};
	const markdownPaths = paths.filter((p) => p.endsWith(".md"));
	return {
		files,
		paths,
		// The paths a check reads every file of, and the runner's digest of each.
		sources: () => scanned(input).sort(),
		blobs: () => blobs(input).sort(),
		digest: (path) => input.digest(path),
		set,
		before: input.before,
		place,
		under,
		one,
		some,
		filled: (name) => (places?.[name] === undefined || places[name].length === 0 ? undefined : one(name)),
		docs: () => some(under("docs-folder", markdownPaths), "no document is there"),
		markdown: () => some(markdownPaths, "no Markdown file is there"),
		markdownPaths,
		skip, compare,
		// Says where the settings at the merge base name more for this place than these do.
		moved: (name) => {
			const why = renamed(had, name, place(name));
			if (why) skip(why);
		},
		at: (path, line, message) => found.push({ entry, path, line, message }),
		base: () => {
			if (input.before === undefined) throw new NotJudged("there is no merge base");
			return input.before;
		},
	};
}

// The register: a table whose first cells are id, status and issue.
function register(x) {
	const path = x.one("tickets");
	const rows = read(x.files, path)
		.split("\n")
		.flatMap((line, i) => {
			const cells = line.split("|").map((c) => c.trim());
			const id = /^([A-Z]+)-\d+$/.exec((cells[1] ?? "").replace(/^[`*]+|[`*]+$/g, ""));
			if (id) return [{ id: id[0], kind: id[1], status: (cells[2] ?? "").toLowerCase(), issue: cells[3], n: i + 1 }];
			if (cells.length > 1 && cells.slice(0, 2).some((c) => /^\W*[A-Z]+-\d+/.test(c))) x.skip(`${path} line ${i + 1} is a row this cannot read`);
			return [];
		});
	if (!rows.length) throw new NotJudged(`${path} holds no row`);
	return { path, rows };
}

// Every line that holds an id of one of these forms, with the id.
function cited(x, kinds, skip) {
	const form = new RegExp(`(?<![\\w.-])(?:${[...kinds].join("|")})-\\d+(?![\\w-])`, "g");
	const out = [];
	for (const path of x.some(x.sources().filter((p) => !skip.includes(p)), "no file to read ids in")) {
		x.files[path].split("\n").forEach((line, i) => {
			for (const [id] of line.matchAll(form)) out.push({ id, path, n: i + 1 });
		});
	}
	return out;
}

function records(x, any = false) {
	const out = new Map();
	for (const path of x.under("decisions")) {
		const lines = x.files[path].split("\n");
		lines.forEach((line, i) => {
			const h = /^#{1,3} ([A-Z]+-\d+)\b/.exec(line);
			if (h) out.set(h[1], { path, n: i + 1 });
		});
	}
	if (!out.size && !any) throw new NotJudged("no decision record is there");
	return out;
}

// The status a decision states, undefined where none can be read.
function statusOf(text) {
	const plain = text.replace(/\r\n/g, "\n");
	const stated = header(plain)?.status ?? /^Status:[ \t]*(.+)$/m.exec(plain)?.[1];
	return stated?.replace(/^[^a-z]+/i, "") || undefined;
}

const indexLine = /^- \[.*\]\((.+?)\)(?::.*)?$/;

function supersessions(x, path) {
	return prose(x.files[path]).filter(({ line }) => /^>\s*Superseded\b/.test(line));
}

function freshness8(x, inDocs) {
	const digests = new Map(x.blobs().map((p) => [x.digest(p), p]));
	const read = x.sources().filter((p) => p.endsWith(".md") === inDocs && !generated(x.files[p]));
	for (const path of x.some(read, inDocs ? "no document is there" : "no source file is there")) {
		x.files[path].split("\n").forEach((line, i) => {
			for (const [hex] of line.matchAll(/(?<![0-9a-f])[0-9a-f]{64}(?![0-9a-f])/g)) {
				if (digests.has(hex)) x.at(path, i + 1, `the digest of ${digests.get(hex)} is written by hand`);
			}
		});
	}
}

function lockVersions(x) {
	const out = new Map();
	const add = (name, version) => out.set(name, (out.get(name) ?? new Set()).add(version));
	const lock = x.files["pnpm-lock.yaml"];
	if (lock !== undefined) {
		let name;
		for (const line of lock.split("\n")) {
			const dep = /^ {6}'?([^ '][^']*?)'?:\s*$/.exec(line);
			if (dep) name = dep[1];
			const version = /^ {8}version: '?(\d+\.\d+\.\d+)/.exec(line);
			if (name && version) add(name, version[1]);
		}
		if (!out.size && /^\s*(?:dependencies|devDependencies):\s*$/m.test(lock) && !/: (?:link|file):/.test(lock)) x.skip("pnpm-lock.yaml holds dependencies in no form this reads");
	}
	for (const [, name, version] of (x.files["go.mod"] ?? "").matchAll(/^(?:require )?\s*(\S+\.\S+\/\S+) v(\d+\.\d+\.\d+)/gm)) add(name, version);
	if (!out.size) throw new NotJudged("no lockfile names a version");
	return out;
}

// The way from one folder of the tree to a path. posix.relative reads the folder the
// process was started in, which a check may not.
function relative(from, to) {
	const parts = (p) => posix.normalize(`/${p}`).split("/").filter(Boolean);
	const [a, b] = [parts(from), parts(to)];
	let shared = 0;
	while (shared < a.length && a[shared] === b[shared]) shared++;
	return [...a.slice(shared).map(() => ".."), ...b.slice(shared)].join("/");
}

// The kind of a README from where it lies.
function readmeKind(x, path) {
	const dir = posix.dirname(path);
	if (dir === ".") return x.paths.some((p) => p.startsWith("cmd/")) ? "product" : undefined;
	const code = x.paths.some((p) => posix.dirname(p) === dir && /(\.go|\.ts|\.tsx|\/package\.json)$/.test(p));
	return code ? "package" : "folder";
}

function readmes(x, kind) {
	const named = x.filled("readme-kinds");
	const wanted = { ...x.set.readmeKinds, ...(named ? lists(x.files, named) : {}) }[kind];
	const ofKind = x.paths.filter((p) => posix.basename(p) === "README.md" && readmeKind(x, p) === kind);
	for (const path of x.some(ofKind, `no ${kind} README is there`)) {
		const got = headings(x.files[path]).filter((h) => h.level === 2).map((h) => h.text);
		const missing = x.some(wanted, `no part of a ${kind} README is listed`).filter((w) => !got.includes(w));
		if (missing.length) x.at(path, 1, `this ${kind} README lacks ${missing.join(", ")}`);
		else if (kind === "product" && !inOrder(wanted, got)) x.at(path, 1, `the parts stand out of their order: ${wanted.join(", ")}`);
	}
}

// After a comma, a "but" with a subject of its own starts a new clause: an ordinary contrast.
const NOT_BUT = /\b(?:is|are|was|it's|this is) not (?:just |only |merely )?[^.,;:!?]{1,40}?(?: but\b|, but\b(?! (?:it|they|we|you|I|he|she|this|that|there)\b| (?:the|a|an|its) [\w-]+ (?:is|are|was|were)\b))|\bnot (?:just|only|merely) [^.;:!?]{1,60}?\bbut\b/i;

export const ENTRIES = {
	"agents-tickets-8-no-row": (x) => {
		const { path, rows } = register(x);
		const have = new Set(rows.map((r) => r.id));
		for (const c of cited(x, new Set(rows.map((r) => r.kind)), [path])) {
			if (!have.has(c.id)) x.at(c.path, c.n, `${c.id} has no row in ${path}`);
		}
	},
	"agents-tickets-8-no-link": (x) => {
		const { path, rows } = register(x);
		for (const r of rows) {
			if (!x.set.statuses.includes(r.status)) x.skip(`${path} line ${r.n}: ${r.id} has the status "${r.status}", which is not one of ${x.set.statuses.join(", ")}`);
			else if (r.status === "open" && !/https?:\/\/|#\d+/.test(r.issue ?? "")) x.at(path, r.n, `${r.id} is open and has no issue link`);
		}
	},
	"agents-tickets-8-twice": (x) => {
		const { path, rows } = register(x);
		const seen = new Set();
		for (const r of rows) {
			if (seen.has(r.id)) x.at(path, r.n, `${r.id} has a second row`);
			seen.add(r.id);
		}
	},
	"docs-freshness-1-header": (x) => {
		const index = x.one("docs-index");
		for (const path of x.docs()) {
			if (path === index) continue;
			const h = header(x.files[path]);
			if (!h?.type || !h.status || !(h.as_of || h.version)) x.at(path, 1, "no header with a type, a status and a version or as-of date");
		}
	},
	"docs-freshness-1-index": (x) => {
		const index = x.one("docs-index");
		const text = read(x.files, index);
		const want = new Map();
		for (const path of x.docs()) {
			if (path === index) continue;
			const h = header(x.files[path]);
			if (!h) continue;
			const rel = relative(posix.dirname(index), path);
			const title = headings(x.files[path])[0]?.text ?? rel;
			want.set(rel, `- [${title}](${rel}): ${h.type}, ${h.status}, ${h.as_of ?? h.version}`);
		}
		const lines = text.split("\n");
		lines.forEach((line, i) => {
			const row = indexLine.exec(line);
			if (row && want.get(row[1]) !== line) x.at(index, i + 1, `the line for ${row[1]} is not the one made from its header`);
		});
		for (const [rel] of want) if (!lines.some((l) => indexLine.exec(l)?.[1] === rel)) x.at(index, 1, `${rel} is not in the index`);
	},
	"docs-freshness-2-working": (x) => {
		x.some(x.set.working, "no kind of working material is listed");
		for (const path of x.docs()) {
			const type = header(x.files[path])?.type;
			const name = posix.basename(path, ".md").toLowerCase();
			if (x.set.working.some((w) => type === w || name === w || name.startsWith(`${w}-`))) x.at(path, 1, "working material stands among the docs");
		}
	},
	"docs-freshness-2-untyped": (x) => {
		const index = x.filled("docs-index");
		for (const path of x.docs()) {
			const text = x.files[path];
			if (path === index || generated(text)) continue;
			const type = header(text)?.type;
			if (!x.set.types.includes(type) && !x.set.working.includes(type)) x.at(path, 1, type ? `${type} is not a type of the list` : "this file under the docs has no type");
		}
	},
	"docs-freshness-3-date-only": (x) => {
		const before = x.base();
		x.moved("docs-folder");
		const without = (t) => t.replace(/^as_of:.*$/m, "").replace(/^(Status:.*?)(?:As of|Date):? [^.\n]+(?:\.|$)/m, "$1");
		// A doc the base lacks may be one that left it under another name.
		const gone = Object.keys(before).filter((p) => p.endsWith(".md") && !own(x.files, p));
		for (const path of x.docs()) {
			const now = x.files[path];
			if (generated(now)) continue;
			const was = own(before, path) ? [before[path]] : gone.map((p) => before[p]);
			if (!was.includes(now) && was.some((old) => without(old) === without(now))) x.at(path, 1, "the date moved and the words did not");
		}
	},
	"docs-freshness-3-back-link": (x) => {
		for (const path of x.docs()) {
			for (const { line, n } of supersessions(x, path)) {
				const link = /\]\(([^)#]+)/.exec(line);
				if (!/\d{4}-\d{2}-\d{2}/.test(line)) x.at(path, n, "the note of the superseded section has no date");
				if (!link) x.at(path, n, "the note names no replacement");
				else {
					const target = posix.join(posix.dirname(path), link[1]);
					const back = relative(posix.dirname(target), path);
					if (!own(x.files, target) || !x.files[target].includes(`](${back}`)) x.at(path, n, `${link[1]} does not link back`);
				}
			}
		}
	},
	"docs-freshness-3-no-date": (x) => {
		for (const path of x.docs()) {
			const h = header(x.files[path]);
			if (h && !h.as_of && !h.version && !generated(x.files[path])) x.at(path, 1, "this doc has no as-of date");
		}
	},
	"docs-freshness-5-edited": (x) => {
		const before = x.base();
		const patterns = x.place("decisions").map(glob);
		const decision = (p) => patterns.some((g) => g.test(p));
		const words = (t) => t.replace(/\r\n/g, "\n").split("\n").filter((l) => !/^(status:|>\s*Superseded\b)/i.test(l)).join("\n").trim();
		x.under("decisions", [...new Set([...Object.keys(before), ...x.paths])]);
		x.some([...Object.keys(before), ...x.paths].filter(decision), "no decision record is there");
		let red = false;
		const at = (path, message) => {
			red = true;
			x.at(path, 1, message);
		};
		for (const path of Object.keys(before).filter(decision)) {
			const old = before[path];
			if (own(x.files, path) && words(x.files[path]) === words(old)) {
				// The status line is not among the words: an accepted decision stays accepted, or is superseded.
				if (/^accepted\b/i.test(statusOf(old) ?? "") && !/^(accepted|superseded by)\b/i.test(statusOf(x.files[path]) ?? "")) at(path, "an accepted decision's status is taken back");
				continue;
			}
			const status = statusOf(old);
			if (status === undefined) {
				if (posix.basename(path) !== "README.md") x.skip(`${path} changed and states no status this can read`);
			} else if (/^accepted\b/i.test(status)) at(path, own(x.files, path) ? "the text of an accepted decision changed" : "an accepted decision was removed");
		}
		// A record the base lacks, beside a file the change takes away, may be an old one moved here.
		const moved = x.paths.find((p) => decision(p) && p.endsWith(".md") && maybeMoved(x.files, before, p));
		const seen = moved ?? Object.keys(before).find(decision) ?? x.paths.find(decision);
		const why = seen === undefined ? undefined : x.compare("decisions", seen);
		if (why && !(red && moved)) x.skip(why);
	},
	"docs-freshness-5-unmarked": (x) => {
		const all = records(x, true);
		// A record with no numbered heading is known by the name of its file.
		const numbered = new Set([...all.values()].map((r) => r.path));
		for (const path of x.under("decisions")) {
			const name = posix.basename(path, ".md");
			if (path.endsWith(".md") && !numbered.has(path) && name !== "README" && name !== "index") all.set(name, { path });
		}
		if (!all.size) throw new NotJudged("no decision record is there");
		// Whether `to` is a record that says `words` of the other; a name with no record is said, or red where numbered.
		const link = (from, to, form, message) => {
			const there = all.get(to);
			if (there) {
				if (!form.test(x.files[there.path])) x.at(from, 1, message);
			} else if (/^[A-Z]+-\d+$/.test(to)) x.at(from, 1, message);
			else if (/[a-z].*-|-.*[a-z]/i.test(to)) x.skip(`${from} names ${to}, which is no record`);
		};
		const named = "[`\\[*]*([^\\s`\\[\\]*(),:;']*[^\\s`\\[\\]*(),:;'.])";
		const bare = (name) => name.replace(/\.md$/, "");
		const literal = (name) => name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
		for (const [id, { path }] of all) {
			const text = x.files[path];
			for (const [, old] of text.matchAll(new RegExp(`\\bSupersedes ${named}`, "g"))) {
				link(path, bare(old), new RegExp(`superseded by [\`\\[*]*${literal(id)}(?![\\w-])`, "i"), `${bare(old)} is not marked as superseded by ${id}`);
			}
			for (const [, next] of text.matchAll(new RegExp(`^Status: superseded by ${named}`, "gim"))) {
				link(path, bare(next), new RegExp(`Supersedes [\`\\[*]*${literal(id)}(?![\\w-])`), `${bare(next)} does not say it supersedes ${id}`);
			}
		}
	},
	"docs-freshness-8-doc": (x) => freshness8(x, true),
	"docs-freshness-8-source": (x) => freshness8(x, false),
	"docs-links-2-decision": (x) => {
		const all = records(x);
		for (const c of cited(x, new Set([...all.keys()].map((id) => id.split("-")[0])), [])) {
			if (!all.has(c.id)) x.at(c.path, c.n, `no decision ${c.id}`);
		}
	},
	"docs-links-2-rule": (x) => {
		const source = x.one("rule-list");
		const form = /(?<![\w./-])[a-z]+(?:\.[a-z][a-z-]*)+\.\d+(?![\w-]|\.\d)/g;
		const ids = new Set(read(x.files, source).match(form));
		if (!ids.size) throw new NotJudged(`${source} holds no rule id`);
		const topic = (id) => id.slice(0, id.lastIndexOf("."));
		const topics = new Set([...ids].map(topic));
		for (const path of x.some(x.sources().filter((p) => p !== source), "no file to read ids in")) {
			x.files[path].split("\n").forEach((line, i) => {
				for (const [id] of line.matchAll(form)) if (topics.has(topic(id)) && !ids.has(id)) x.at(path, i + 1, `no rule ${id}`);
			});
		}
	},
	"docs-links-3-path": (x) => {
		for (const path of x.markdown()) {
			if (x.set.history.includes(posix.basename(path))) continue;
			for (const { line, n } of prose(x.files[path])) {
				for (const sentence of line.split(/(?<=[.!?])\s+/)) {
					if (x.set.gone.some((g) => sentence.includes(g))) continue;
					for (const [, named] of sentence.matchAll(/`([\w.@-]+(?:\/[\w.@-]+)*\/(?:[\w.@-]*\.[a-z]+)?)`/g)) {
						if (named.split("/").some((part) => x.set.built.includes(part))) continue;
						const there = [named, posix.join(posix.dirname(path), named)].some((t) => own(x.files, t) || x.paths.some((p) => p.startsWith(t.endsWith("/") ? t : `${t}/`)));
						if (!there) x.at(path, n, `${named} is not in the tree`);
					}
				}
			}
		}
	},
	"docs-links-3-claim": (x) => {
		const workflows = x.paths.filter((p) => /^\.github\/workflows\/.*\.ya?ml$/.test(p));
		for (const path of x.markdown()) {
			for (const { line, n } of prose(x.files[path])) {
				for (const [, command] of line.matchAll(/\bCI runs `([^`]+)`/g)) {
					if (!workflows.some((w) => x.files[w].includes(command))) x.at(path, n, `no workflow runs ${command}`);
				}
			}
		}
	},
	"docs-links-3-version": (x) => {
		const versions = lockVersions(x);
		for (const path of x.markdown()) {
			if (x.set.history.includes(posix.basename(path))) continue;
			for (const { line, n } of prose(x.files[path])) {
				for (const [, name, version] of line.matchAll(/(?<![\w/@.-])(@?[\w./-]+) v?(\d+\.\d+\.\d+)/g)) {
					const locked = versions.get(name);
					if (locked && !locked.has(version)) x.at(path, n, `${name} is ${[...locked].join(" and ")} in the lockfile, not ${version}`);
				}
			}
		}
	},
	"docs-samples-1-untested-step": (x) => {
		const tests = x.paths.filter((p) => /(_test\.go|\.(test|spec)\.tsx?)$/.test(p));
		for (const path of x.some(x.under("install-guides"), "no install guide is there")) {
			const lines = x.files[path].split("\n");
			const step = lines.findIndex((l) => /^\d+\. /.test(l));
			if (step < 0 || !lines.some((l) => /^\s*```/.test(l))) continue;
			const name = posix.basename(path);
			if (!tests.some((t) => x.files[t].includes(name))) x.at(path, step + 1, "no test runs the blocks of these steps");
		}
	},
	"docs-samples-2-package": (x) => readmes(x, "package"),
	"docs-samples-2-folder": (x) => readmes(x, "folder"),
	"docs-samples-2-product-order": (x) => readmes(x, "product"),
	"docs-samples-5-heading": (x) => {
		const wanted = x.some(list(x.files, x.one("profile-headings")), "no heading is listed");
		for (const path of x.some(x.under("profiles"), "no profile page is there")) {
			const got = headings(x.files[path]).filter((h) => h.level === 2).map((h) => h.text);
			if (!inOrder(wanted, got)) x.at(path, 1, `the fixed headings, in their order: ${wanted.join(", ")}`);
		}
	},
	"docs-samples-5-page": (x) => {
		const source = x.one("project-list");
		const names = x.some(list(x.files, source), `${source} names no project`);
		const profiles = new Set(x.under("profiles").map((p) => posix.basename(p, ".md")));
		for (const name of names) if (!profiles.has(name)) x.at(source, lineOf(x.files[source], name), `${name} has no profile page`);
	},
	"docs-voice-1-dash": (x) => {
		for (const path of x.some(x.sources(), "no file is there")) {
			x.files[path].split("\n").forEach((line, i) => {
				if (line.includes(DASH)) x.at(path, i + 1, "an em dash");
			});
		}
	},
	"docs-voice-1-heading-case": (x) => {
		const source = x.filled("name-list");
		const names = new Set(source ? list(x.files, source) : []);
		for (const path of x.markdown()) {
			for (const h of headings(x.files[path])) {
				const later = bare(h.text).split(/\s+/).slice(1);
				const wrong = later.find((w) => /^[A-Z][a-z]+$/.test(w) && !names.has(w));
				if (wrong) x.at(path, h.n, `${wrong} is capitalised in a heading and is not a listed name`);
			}
		}
	},
	"docs-voice-2-filler": (x) => {
		const words = x.some(list(x.files, x.one("filler-list")), "no filler word is listed");
		const form = new RegExp(`(?<![\\w-])(${words.map((w) => w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("|")})(?![\\w-])`, "i");
		for (const path of x.markdown()) {
			for (const { line, n } of prose(x.files[path])) {
				const hit = form.exec(bare(line));
				if (hit) x.at(path, n, `${hit[1]} is filler`);
			}
		}
	},
	"docs-voice-2-not-but": (x) => {
		for (const path of x.markdown()) {
			for (const { line, n } of prose(x.files[path])) if (NOT_BUT.test(bare(line))) x.at(path, n, "the not-X-but-Y form");
		}
	},
	"docs-glossary-4-jargon": (x) => {
		const words = x.some(list(x.files, x.one("jargon-list")), "no word is listed").map((w) => w.toLowerCase());
		const how = x.under("howto", x.markdownPaths);
		const pages = x.paths.filter((p) => p === "README.md" || how.includes(p));
		for (const path of x.some(pages, "no README or how-to is there")) {
			for (const { line, n } of prose(x.files[path])) {
				const spaced = (t) => ` ${t.split(/[^a-z0-9-]+/).filter(Boolean).join(" ")} `;
				const got = spaced(bare(line).toLowerCase());
				const hit = words.find((w) => got.includes(spaced(w)));
				if (hit) x.at(path, n, `${hit} is a word of the project's own`);
			}
		}
	},
};

/**
 * input: {entries: [{entry, options?, places?}], files: {path: text}, before?: {path: text}}.
 * before is undefined where there is no merge base; a path it lacks is a new file.
 */
export function check(input) {
	input = openInput(input);
	const findings = [];
	const notJudged = [];
	const notes = [];
	for (const { entry, options, places, basePlaces } of input.entries) {
		if (!Object.hasOwn(ENTRIES, entry)) {
			notJudged.push({ entry, reason: "no such entry" });
			continue;
		}
		const found = [];
		const skipped = new Set();
		try {
			ENTRIES[entry](context(input, options, places, found, entry, skipped, basePlaces, notes));
			findings.push(...found);
			for (const reason of skipped) notJudged.push({ entry, reason });
		} catch (e) {
			// A file of a shape nobody foresaw costs its own entry, not the others' findings.
			notJudged.push({ entry, reason: e instanceof NotJudged ? e.message : `the input has an unexpected shape: ${e.message}` });
		}
	}
	return { findings, notJudged, ...(notes.length ? { notes } : {}) };
}
