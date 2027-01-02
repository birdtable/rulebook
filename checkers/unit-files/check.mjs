// Reads a project's service-manager files (systemd .service, launchd .plist). It reads no disk and starts no
// program: the runner hands it the files of the place named in each entry's `files`.

import { taken } from "./places.mjs";
import { NotJudged, openInput } from "./input.mjs";

// sections reads a unit file into { Section: { Key: { value, line } } } and the line of each section's head. The
// last line of a key wins, and an empty value takes the key out, as systemd reads them.
function sections(text) {
	// No prototype: a section named [__proto__] is a section like any other.
	const keys = Object.create(null);
	const heads = Object.create(null);
	let section = "";
	const lines = text.split("\n").map((l) => l.replace(/\r$/, ""));
	// systemd drops a comment line before it looks for the backslash, inside a continued value too.
	const comment = (l) => /^\s*[#;]/.test(l);
	for (let i = 0; i < lines.length; i++) {
		const line = i + 1;
		let whole = lines[i];
		if (comment(whole)) {
			continue;
		}
		while (whole.endsWith("\\") && i + 1 < lines.length) {
			const next = lines[++i];
			if (!comment(next)) {
				whole = `${whole.slice(0, -1)} ${next}`;
			}
		}
		const trimmed = whole.trim();
		const head = /^\[(.+)\]$/.exec(trimmed);
		if (head) {
			section = head[1];
			keys[section] ??= Object.create(null);
			heads[section] ??= line;
		} else if (trimmed.includes("=")) {
			const at = trimmed.indexOf("=");
			const key = trimmed.slice(0, at).trim();
			const value = trimmed.slice(at + 1).trim();
			keys[section] ??= Object.create(null);
			if (value === "") {
				delete keys[section][key];
			} else {
				keys[section][key] = { value, line };
			}
		}
	}
	return { keys, heads };
}

// A value a template fills is not judged, and the entry says so.
const filledIn = (found) => found !== undefined && found.value.includes("{{");
const filled = (key) => `${key}= is filled by a template`;
// A span of nothing, in any unit: 0, 0s, 0min.
const zero = (found) => found !== undefined && /^(?=.*0)[0.a-z\s]+$/i.test(found.value);

function restart({ keys }) {
	const unit = keys.Unit;
	const service = keys.Service;
	const set = service?.Restart;
	if (filledIn(set)) {
		return filled("Restart");
	}
	if (set === undefined || set.value === "no") {
		return [];
	}
	if (set.value === "always" || set.value === "on-success") {
		return [[set.line, `Restart=${set.value} restarts it after a clean exit; write Restart=on-failure`]];
	}
	const found = [];
	if (service.RestartSec === undefined) {
		found.push([set.line, "it restarts with no RestartSec=, so with no backoff you stated"]);
	} else if (zero(service.RestartSec)) {
		found.push([service.RestartSec.line, "RestartSec=0 is no backoff"]);
	}
	if (unit?.StartLimitBurst === undefined && service.StartLimitBurst === undefined) {
		found.push([set.line, "it restarts with no StartLimitBurst= in [Unit], so with no limit you stated"]);
	}
	// systemd's own window is 10 seconds, which a backoff can outlast: the limit then never triggers.
	const windows = [unit?.StartLimitIntervalSec, unit?.StartLimitInterval, service.StartLimitInterval];
	if (windows.every((window) => window === undefined)) {
		found.push([set.line, "it restarts with no StartLimitIntervalSec= in [Unit], so with no window for the limit"]);
	}
	const off = windows.find(zero);
	if (off !== undefined) {
		found.push([off.line, "a window of 0 switches the start limit off"]);
	}
	return found;
}

function ready({ keys, heads }) {
	const service = keys.Service;
	if (service === undefined) {
		return [];
	}
	if (filledIn(service.Type)) {
		return filled("Type");
	}
	// With no Type=, a BusName= makes it dbus, and no ExecStart= oneshot.
	const unsaid = service.BusName !== undefined ? "dbus" : service.ExecStart === undefined ? "oneshot" : "simple";
	const type = service.Type?.value ?? unsaid;
	if (type !== "simple" && type !== "exec" && type !== "idle") {
		return [];
	}
	const line = service.Type?.line ?? heads.Service;
	return [[line, `Type=${type} counts as started before it can serve; use Type=notify and send READY=1`]];
}

function keepAlive(path, text) {
	let held;
	try {
		held = job(path, text.replace(/^\uFEFF/, ""));
	} catch (e) {
		if (!(e instanceof Fault)) throw e;
		throw new NotJudged(`${path}: line ${e.line} is not a property list this reads`);
	}
	const alive = held.KeepAlive;
	// launchd ORs the conditions of a dictionary, so any one of these restarts a job that exited cleanly.
	const on = alive?.value;
	const restarts = on === true || on?.SuccessfulExit?.value === true || on?.Crashed?.value === false || on?.OtherJobEnabled !== undefined || on?.PathState !== undefined;
	if (!restarts) return [];
	return [[alive.line, "KeepAlive restarts it after a clean exit; set KeepAlive to { SuccessfulExit: false }"]];
}

// A unit file has a section; a property list starts as XML. A binary property list is neither.
const unit = (judge) => ({
	suffix: ".service",
	read: (text) => {
		const read = sections(text);
		return Object.keys(read.heads).length === 0 ? undefined : judge(read);
	},
});

// A strict reading of both forms. What is known to be wrong is a finding; a form this reader does not know ends
// the file as not judged, so that nothing it could not read passes.
const TEMPLATE_SUFFIX = /\.(tmpl|tpl|in|j2)$/;
const kind = (path) => /\.(service|socket|timer|plist)$/.exec(path.replace(TEMPLATE_SUFFIX, ""))?.[1];

function textOf(files, path) {
	if (files[path] === null) throw new NotJudged(`${path} has no text`);
	return files[path].replace(/^\uFEFF/, "");
}

// The lines of a unit file that systemd would ignore.
function unitFaults(path, text) {
	const found = [];
	let section = false;
	let continued = false;
	text.split("\n").forEach((raw, i) => {
		const line = raw.replace(/\r$/, "").trim();
		if (/^[#;]/.test(line)) return;
		if (continued) {
			continued = line.endsWith("\\");
			return;
		}
		if (line === "") return;
		continued = line.endsWith("\\");
		if (/^\[[^\[\]]+\]$/.test(line)) section = true;
		else if (/^[^=\[{][^=]*=/.test(line)) {
			if (!section) found.push([i + 1, "a setting before the first section is ignored"]);
		} else if (line.includes("{{")) throw new NotJudged(`${path}: line ${i + 1} is filled by a template`);
		else found.push([i + 1, "a line that is no section, setting or comment is ignored"]);
	});
	if (!section) found.push([1, "it has no section"]);
	return found;
}

// Inside <string> white space is the value; anywhere else it is layout.
const opensString = (tag) => tag?.name === "string" && !tag.close && !tag.empty;
const SCALARS = new Set(["string", "integer", "real", "date", "data", "true", "false"]);

// The value a property list holds, each dict member with its line; or the first fault that stops it being one.
function plist(path, text) {
	if (text.startsWith("bplist")) throw new NotJudged(`${path} is a binary property list`);
	const tokens = [];
	let line = 1;
	for (const [token] of text.matchAll(/<\?[^>]*\?>|<!DOCTYPE[^>[]*>|<!--[\s\S]*?-->|<[^<>]*>|[^<]+|</g)) {
		const at = line;
		line += token.split("\n").length - 1;
		if (/^<\?|^<!DOCTYPE|^<!--/.test(token)) continue;
		const tag = /^<(\/?)([A-Za-z]+)(?:\s+[\w:]+="[^"]*")*\s*(\/?)>$/.exec(token);
		if (tag) tokens.push({ name: tag[2], close: tag[1] === "/", empty: tag[3] === "/", line: at });
		else if (token.startsWith("<!")) throw new NotJudged(`${path}: line ${at} holds a form this reader does not know`);
		else if (token === "<") throw new Fault(at, "a tag is not closed");
		else if (token.trim() !== "" || opensString(tokens.at(-1))) tokens.push({ text: token, line: at });
	}
	let i = 0;
	const next = () => tokens[i++] ?? { line, end: true };
	const value = (open) => {
		if (open.text !== undefined || open.close || open.end) throw new Fault(open.line, "a value is wanted here");
		const { name } = open;
		if (name === "dict") {
			const held = Object.create(null);
			while (!open.empty) {
				const key = next();
				if (key.close && key.name === "dict") break;
				if (key.name !== "key" || key.close || key.empty) throw new Fault(key.line, "a dict wants a <key> here");
				const word = next();
				const end = word.text === undefined ? word : next();
				if (end.name !== "key" || !end.close) throw new Fault(end.line, "a <key> is not closed");
				held[word.text?.trim() ?? ""] = { value: value(next()), line: key.line };
			}
			return held;
		}
		if (name === "array") {
			const held = [];
			while (!open.empty) {
				const member = next();
				if (member.close && member.name === "array") break;
				held.push(value(member));
			}
			return held;
		}
		if (!SCALARS.has(name)) throw new NotJudged(`${path}: <${name}> is not a form this reader knows`);
		if (open.empty) return name === "true" ? true : name === "false" ? false : "";
		let end = next();
		const held = end.text ?? "";
		if (end.text !== undefined) end = next();
		if (end.name !== name || !end.close) throw new Fault(end.line, `<${name}> is not closed`);
		return name === "true" ? true : name === "false" ? false : held;
	};
	const root = next();
	if (root.name !== "plist" || root.close || root.empty) throw new Fault(root.line, "it does not start with <plist>");
	const held = value(next());
	const end = next();
	if (end.name !== "plist" || !end.close || i < tokens.length) throw new Fault(end.line, "<plist> is not closed where it should be");
	return held;
}

class Fault extends Error {
	constructor(line, message) {
		super(message);
		this.line = line;
	}
}

function parsed(path, text) {
	try {
		return plist(path, text);
	} catch (e) {
		if (!(e instanceof Fault)) throw e;
		if (text.includes("{{")) throw new NotJudged(`${path}: line ${e.line} is filled by a template`);
		throw e;
	}
}

// The dict a property list of a job holds; another top value would read as a job with no key.
function job(path, text) {
	const held = parsed(path, text);
	if (typeof held !== "object" || Array.isArray(held)) throw new NotJudged(`${path}: its top value is not a dict`);
	return held;
}

// A place that takes no tracked file is named, so that another place of the list does not hide it.
function hollow(files, name, named, skip) {
	for (const place of named.filter((p) => under(files, [p]).length === 0)) skip(`the place ${name}: ${place} holds no tracked file`);
}

// The files at the place `files` of one kind, a template's own suffix left off.
function placed(x, kinds) {
	const named = [x.places?.files ?? []].flat();
	if (named.length === 0 || !named.every((place) => typeof place === "string" && place !== "")) throw new NotJudged("the place files is not filled");
	const paths = under(x.files, named).filter((path) => kinds.includes(kind(path)));
	if (paths.length === 0) throw new NotJudged(`no ${kinds.map((k) => `.${k}`).join(" or ")} file at ${named.join(", ")}`);
	hollow(x.files, "files", named, x.skip);
	return paths;
}

// Each file is read on its own: one that cannot be read costs itself, and a property list's fault is left to
// well-formed.
function each(x, kinds, judge) {
	for (const path of placed(x, kinds)) {
		try {
			judge(path, textOf(x.files, path));
		} catch (e) {
			if (e instanceof NotJudged) x.skip(e.message);
			else if (e instanceof Fault) x.skip(`${path} is not well formed`);
			else throw e;
		}
	}
}

function wellFormed(x) {
	each(x, ["service", "socket", "timer", "plist"], (path, text) => {
		if (kind(path) !== "plist") {
			for (const [line, message] of unitFaults(path, text)) x.at(path, line, `daemon.units.1: ${message}`);
			return;
		}
		try {
			parsed(path, text);
		} catch (e) {
			if (!(e instanceof Fault)) throw e;
			x.at(path, e.line, `daemon.units.1: ${e.message}`);
		}
	});
}

// Every service-manager file the project tracks is one of its templates, or a golden of a test.
function templated(x) {
	const named = [x.places?.["unit-templates"] ?? []].flat();
	if (named.length === 0) throw new NotJudged("the place unit-templates is not filled");
	const inside = taken(named);
	const all = Object.keys(x.files)
		.filter((path) => kind(path) && !/(^|\/)(testdata|node_modules)\//.test(path))
		.sort();
	// A property list that no manager loads is another program's file.
	const units = all.filter((path) => kind(path) !== "plist" || !x.hasText(path) || /<key>\s*(Label|ProgramArguments)\s*<\/key>/.test(x.files[path]));
	if (units.length === 0 && !Object.keys(x.files).some(inside)) throw new NotJudged("no service-manager file and no template is tracked");
	for (const path of units) {
		if (!inside(path)) x.at(path, 1, "daemon.units.1: a service-manager file outside the templates was not made from one");
	}
}

function identity(x) {
	each(x, ["service", "plist"], (path, text) => {
		if (kind(path) === "plist") {
			const user = job(path, text).UserName;
			if (user?.value === "root") x.at(path, user.line, "daemon.units.2: UserName is root");
			return;
		}
		const { keys, heads } = sections(text);
		const { User: user, DynamicUser: dynamic } = keys.Service ?? {};
		if (filledIn(user) || filledIn(dynamic)) throw new NotJudged(`${path}: the identity is filled by a template`);
		if (user?.value === "root" || user?.value === "0") x.at(path, user.line, "daemon.units.2: the service runs as root");
		else if (!user && !/^(yes|true|on|1)$/.test(dynamic?.value ?? "") && /(^|\s)multi-user\.target(\s|$)/.test(keys.Install?.WantedBy?.value ?? "")) {
			x.at(path, heads.Service ?? 1, "daemon.units.2: a system service with no User= and no DynamicUser= runs as root");
		}
	});
}

const SANDBOX = /^(NoNewPrivileges|PrivateTmp|PrivateDevices|PrivateNetwork|PrivateUsers|ProtectSystem|ProtectHome|ProtectKernelTunables|ProtectKernelModules|ProtectControlGroups|RestrictAddressFamilies|RestrictNamespaces|SystemCallFilter|CapabilityBoundingSet|ReadOnlyPaths|InaccessiblePaths|MemoryDenyWriteExecute)$/;

function sandbox(x) {
	each(x, ["service"], (path, text) => {
		const { keys, heads } = sections(text);
		const held = Object.entries(keys.Service ?? {}).filter(([key]) => SANDBOX.test(key));
		// An empty bounding set drops every capability, and sections() keeps no empty value.
		if (held.some(([, found]) => !/^(no|false|off|0)$/.test(found.value)) || /^\s*CapabilityBoundingSet\s*=\s*$/m.test(text)) return;
		x.at(path, heads.Service ?? 1, "daemon.units.2: the service sets no sandbox key");
	});
}

// The notes the project names state the trust line under a heading that says so.
function trustLine(x) {
	const named = [x.places?.["daemon-notes"] ?? []].flat();
	if (named.length === 0) throw new NotJudged("the place daemon-notes is not filled");
	const paths = under(x.files, named).filter((path) => path.endsWith(".md"));
	if (paths.length === 0) throw new NotJudged(`no .md file at ${named.join(", ")}`);
	hollow(x.files, "daemon-notes", named, x.skip);
	const heads = [];
	for (const path of paths) {
		const lines = textOf(x.files, path).split("\n");
		lines.forEach((line, i) => {
			const level = /^(#{1,6})[ \t].*\btrust\b/i.exec(line)?.[1].length;
			if (!level) return;
			const next = lines.slice(i + 1).find((l) => l.trim() !== "");
			const empty = next === undefined || (/^#{1,6}[ \t]/.test(next) && next.indexOf(" ") <= level);
			heads.push({ path, line: i + 1, empty });
		});
	}
	if (heads.length === 0) x.at(paths[0], 1, 'daemon.units.2: no heading of the daemon\'s notes states the trust line: write a heading with the word trust, as in "## Trust", and the line under it');
	else if (heads.every((h) => h.empty)) x.at(heads[0].path, heads[0].line, "daemon.units.2: nothing is written under the trust line's heading");
}

// A daemon is started on its socket, or a recorded decision names it.
function socket(x) {
	const records = under(x.files, [x.places?.["resident-decision"] ?? []].flat());
	const recorded = (name) => {
		const whole = new RegExp(`(^|[^\\w-])${name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}($|[^\\w-])`);
		return records.some((path) => whole.test(textOf(x.files, path)));
	};
	each(x, ["service", "plist"], (path, text) => {
		const name = path.replace(TEMPLATE_SUFFIX, "").replace(/^.*\//, "").replace(/\.(service|plist)$/, "");
		if (kind(path) === "plist") {
			const held = job(path, text);
			// A job that the clock starts is no daemon.
			if (held.Sockets || held.StartInterval || held.StartCalendarInterval || !(held.KeepAlive || held.RunAtLoad)) return;
		} else {
			const { keys } = sections(text);
			if (keys.Service?.Type?.value === "oneshot" || keys.Service?.Sockets) return;
			const own = path.replace(/\.service((\.[a-z0-9]+)?)$/, ".socket$1");
			// A timer beside it starts it, and a template of one instance a connection has its socket without the @.
			if (Object.hasOwn(x.files, own) || Object.hasOwn(x.files, path.replace(/\.service((\.[a-z0-9]+)?)$/, ".timer$1"))) return;
			const shared = path.replace(/@\.service((\.[a-z0-9]+)?)$/, ".socket$1");
			if (shared !== path && Object.hasOwn(x.files, shared) && /^\s*Accept\s*=\s*(yes|true|on|1)\s*$/m.test(textOf(x.files, shared))) return;
		}
		if (!recorded(name)) x.at(path, 1, `daemon.lifecycle.5: ${name} has no socket unit and no recorded decision names it`);
	});
}

// instructions lists a Dockerfile's instructions with their first lines: a continued line and a heredoc's body
// belong to the line that opens them.
function instructions(text) {
	const out = [];
	let open = false;
	let ends = [];
	text.split("\n").forEach((line, i) => {
		if (ends.length) {
			if (line.trim() === ends[0]) ends.shift();
			return;
		}
		if (/^\s*#/.test(line)) return;
		if (!open) out.push([i + 1, line]);
		ends = [...line.matchAll(/(?<=^|\s)<<-?["']?([A-Za-z_]\w*)/g)].map((m) => m[1]);
		open = /\\\s*$/.test(line);
	});
	return out;
}

// image: each base is pinned by digest, and the last stage runs as a user that is not root.
function image({ files, places, at, skip }) {
	const named = [places?.files ?? []].flat();
	if (!named.length) throw new NotJudged("the place files is not filled");
	const paths = under(files, named);
	if (!paths.length) skip(`no file at ${named.join(", ")}`);
	for (const path of paths) {
		const stages = new Map();
		let stage;
		let user;
		let last = 0;
		for (const [n, line] of instructions(files[path])) {
			const from = /^\s*FROM\s+(?:--platform=\S+\s+)?(\S+)(?:\s+AS\s+(\S+))?/i.exec(line);
			if (from) {
				const [, base, name] = from;
				const over = base.toLowerCase();
				if (base !== "scratch" && !stages.has(over) && !base.includes("@sha256:")) at(path, n, `the base ${base} is not pinned by digest`);
				user = stages.get(over);
				stage = name?.toLowerCase();
				if (stage) stages.set(stage, user);
				last = n;
			}
			const set = /^\s*USER\s+([^\s:]+)/i.exec(line);
			if (set) {
				user = set[1];
				if (stage) stages.set(stage, user);
			}
		}
		if (!last) skip(`${path} has no FROM line`);
		else if (user === undefined || user === "root" || user === "0") at(path, last, "the image runs as root: the last stage names no other USER");
	}
}

export const ENTRIES = {
	image: { run: image },
	"well-formed": { run: wellFormed },
	templated: { run: templated },
	identity: { run: identity },
	sandbox: { run: sandbox },
	"trust-line": { run: trustLine },
	socket: { run: socket },
	restart: unit(restart),
	ready: unit(ready),
	"keep-alive": {
		suffix: ".plist",
		read: (text, path) => (/^\uFEFF?\s*</.test(text) ? keepAlive(path, text) : undefined),
	},
};

// under lists the paths a named place takes.
function under(files, places) {
	return Object.keys(files).filter(taken(places)).sort();
}

/**
 * check({ entries, files, before }) gives { findings: [{ entry, path, line, message }],
 * notJudged: [{ entry, reason }] }. An entry's place is its option `files`: one path or a list of them.
 */
export function check(input) {
	input = openInput(input);
	const findings = [];
	const notJudged = [];
	for (const { entry, options, places } of input.entries ?? []) {
		if (!Object.hasOwn(ENTRIES, entry)) {
			notJudged.push({ entry, reason: "this checker has no such entry" });
			continue;
		}
		const { suffix, read, run } = ENTRIES[entry];
		const wrong = Object.entries(places ?? {}).find(([name, value]) => name !== "files" && ![value].flat().every((p) => typeof p === "string" && p !== ""));
		if (wrong) {
			notJudged.push({ entry, reason: `the place ${wrong[0]} is not a path or a list of paths` });
			continue;
		}
		if (run) {
			try {
				run({
					files: input.files,
					hasText: input.hasText,
					options,
					places,
					skip: (reason) => notJudged.push({ entry, reason }),
					at: (path, line, message) => findings.push({ entry, path, line, message }),
				});
			} catch (e) {
				if (!(e instanceof NotJudged)) throw e;
				notJudged.push({ entry, reason: e.message });
			}
			continue;
		}
		const named = [places?.files ?? []].flat();
		if (named.length === 0 || !named.every((place) => typeof place === "string" && place !== "")) {
			notJudged.push({ entry, reason: "the place files is not filled" });
			continue;
		}
		const paths = under(input.files, named).filter((path) => `.${kind(path)}` === suffix);
		if (paths.length === 0) {
			notJudged.push({ entry, reason: `no ${suffix} file at ${named.join(", ")}` });
			continue;
		}
		hollow(input.files, "files", named, (reason) => notJudged.push({ entry, reason }));
		for (const path of paths) {
			let found;
			try {
				found = read(input.files[path], path);
			} catch (e) {
				if (!(e instanceof NotJudged)) throw e;
				notJudged.push({ entry, reason: e.message });
				continue;
			}
			if (found === undefined) {
				notJudged.push({ entry, reason: `${path} is not a text file of the shape this entry reads` });
				continue;
			}
			if (typeof found === "string") {
				notJudged.push({ entry, reason: `${path}: ${found}` });
				continue;
			}
			findings.push(...found.map(([line, message]) => ({ entry, path, line, message })));
		}
	}
	return { findings, notJudged };
}
