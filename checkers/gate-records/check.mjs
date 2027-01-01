// The rulebook's checks over a project's gate records: exceptions, parked items, quarantined tests,
// metrics, budgets, ceilings and legacy files. check(input) reads nothing but input.
import { posix } from "node:path";
import { fresh, isDate, NotJudged, own, run } from "./read.mjs";
import { goModules } from "./go-mod.mjs";
import { switchedOff } from "./lint-off.mjs";

// Rule data an option may replace. Where files lie is never a default: it is a place.
const DEFAULTS = {
	sources: [".cjs", ".go", ".js", ".jsx", ".mjs", ".ts", ".tsx"],
};

const filled = (value) => typeof value === "string" && value.trim() !== "";

// The records of the allow files.
function* allowRows(x) {
	for (const path of [x.set.allow].flat()) {
		for (const row of x.rows(path, "allow")) yield { ...row, path, line: x.line(path, row.entry) };
	}
}

const allowed = (x) => x.some([...allowRows(x)], "the allow list");

// The rows that hold a date; each that does not is said to be unjudged.
function dated(x, rows, key, name) {
	return rows.filter((row) => {
		if (isDate(row[key])) return true;
		x.skip(`${name(row)} holds no date in ${key}`);
		return false;
	});
}

// Whether a path holds no more than another does: the same, or below it.
function within(path, wider) {
	if (path === wider) return true;
	// A path that climbs, or that starts at the root, is not known to lie below another.
	if (String(path).split("/").includes("..")) return false;
	if (wider === ".") return !String(path).startsWith("/");
	const folder = wider.endsWith("/") ? wider : `${wider}/`;
	return String(path).startsWith(folder);
}

// A list compared with the base's is not judged where the base lacks it and it may have moved.
function stayed(x, key) {
	const why = x.compare(key);
	if (why) throw new NotJudged(why);
}

// The gate-change records this change added.
function added(x) {
	const before = x.base();
	stayed(x, "changes");
	const old = own(before, x.set.changes) ? x.rows(x.set.changes, "changes", before) : [];
	const now = own(x.files, x.set.changes) ? x.rows(x.set.changes, "changes") : [];
	// A record is what it lets through: its order, its wording and the decision it cites are not.
	return fresh(now, old, (record) => [record.adds, record.widens, record.raises, record.moves, record.to]);
}

function exemptions(x) {
	const before = x.base();
	const path = x.set.exemptions;
	const now = x.some(x.rows(path, "exemptions"), path);
	if (!now.every((row) => filled(row.id) && filled(row.rule) && filled(row.path))) {
		throw new NotJudged(`${path} holds a row with no id, rule or path`);
	}
	const old = own(before, path) ? x.rows(path, "exemptions", before) : [];
	return { path, now, old };
}

// Each row of a list in one file, with what names it in a message.
function each(x, place, key, name, judge) {
	const path = x.set[place];
	for (const row of x.some(x.rows(path, key), path)) judge(row, (message) => x.at(path, x.line(path, row[name]), `${row[name]}: ${message}`));
}

function ceilings(x, files) {
	return x.rows(x.set.ceilings, "shared", files).map((row) => {
		if (!filled(row.path) || typeof row.max_files !== "number") {
			throw new NotJudged(`${x.set.ceilings} holds a row with no path or max_files`);
		}
		return row;
	});
}

function budgets(x, files) {
	const list = x.rows(x.set.budgets, "budgets", files);
	for (const row of list) {
		if (!filled(row.id)) throw new NotJudged(`${x.set.budgets} holds a row with no id`);
		if ([row.limit, row.cpu_limit].some((value) => value !== undefined && typeof value !== "number")) {
			throw new NotJudged(`${x.set.budgets} holds a limit that is not a number`);
		}
	}
	return list;
}

// A source file that the endings at the merge base took and these do not is not judged.
function unsourced(x) {
	if (x.had === null || x.was === null) throw new NotJudged("the settings at the merge base can't be read");
	if (x.had === undefined && x.was === undefined) return;
	const old = x.was?.sources ?? DEFAULTS.sources;
	const takes = (ends, path) => ends.some((end) => path.endsWith(end));
	for (const path of Object.keys(x.files).sort()) {
		if (takes(old, path) && !takes(x.set.sources, path)) x.skip(`${path} is not read now and was by the settings at the merge base`);
	}
}

// The rows of the project's registry of its rules, each with its id.
function registry(x) {
	const path = x.set.registry;
	const rows = x.some(x.rows(path, "rules"), path);
	if (!rows.every((row) => filled(row.id))) throw new NotJudged(`${path} holds a row with no id`);
	return rows.map((row) => ({ row, say: (message) => x.at(path, x.line(path, row.id), `${row.id}: ${message}`) }));
}

// A row's fields that are not filled, each by the words for it.
const lacking = (row, fields) => Object.entries(fields).filter(([key]) => !filled(row[key])).map(([, words]) => words);

// Each string a row holds but its id, with the field it stands in.
function* strings(value, field) {
	if (typeof value === "string") yield [field, value];
	else if (value !== null && typeof value === "object") {
		for (const [key, inner] of Object.entries(value)) yield* strings(inner, field ?? key);
	}
}

// Fields whose whole value may be a file.
const FILES = ["check", "plant", "control", "refusal", "other_plant", "fixture"];

// The files a text of a row claims: a backticked path, or a whole value of a field that names one. A path has a
// slash and ends in a slash or a file's ending, so a command, a tool's entry and a package name are none.
function claims(field, text) {
	const quoted = [...text.matchAll(/`([^`]+)`/g)].map((m) => m[1]);
	return [...quoted, ...(FILES.includes(field) ? [text] : [])]
		.map((word) => word.replace(/(?:#|::|:\d).*$/, ""))
		.filter((word) => /^[^\s*<>{}$]+$/.test(word) && !word.includes("://") && word.includes("/") && /(?:\/|\.[A-Za-z][A-Za-z0-9]*)$/.test(word));
}

// A rule id cited in a text, of a family the registry has. A part of a path is none.
const CITED = /(?<![\w./-])[a-z][a-z0-9_-]*(?:\.[a-z][a-z0-9_-]*)+\.\d+(?![\w/-]|\.\w)/g;

// Whether a word with a slash can be told to be a file of this tree: its first folder is one the tree holds, and it
// ends in a slash or in an ending a tracked file has. A symbol, a module path and a route are none.
function ofTree(files, submodules, word) {
	const [first] = posix.normalize(word).split("/");
	const ending = /\.[^./]*$/.exec(word)?.[0];
	return first !== "" && held(files, submodules, first) && (word.endsWith("/") || Object.keys(files).some((file) => file.endsWith(ending)));
}

function held(files, submodules, path) {
	const clean = posix.normalize(path).replace(/\/$/, "");
	return own(files, clean) || submodules.includes(clean) || Object.keys(files).some((file) => file.startsWith(`${clean}/`));
}

// The rows that still bind or may: a retired one is owed nothing.
const standing = (x) => registry(x).filter(({ row }) => row.status !== "retired");

const RUNGS = ["review", "ratcheted", "zero", "enforced"];

// The fields of a pack file and of what stands in it. There is no other: that is how an expression, a condition
// and a reference to another row are kept out. A reason is free text, and no check reads more than that it is there.
const PACK = ["pack", "rows", "exemptions"];
const ROW = ["id", "level", "check", "plant", "narrows"];
const NARROWS = ["id", "reason"];
const EXEMPTION = ["kind", "rule", "reason"];

const record = (value) => value !== null && typeof value === "object" && !Array.isArray(value);
const oneLine = (value) => filled(value) && !value.trim().includes("\n");

// The pack files a project names, each with its rows and exemptions.
function packs(x) {
	const paths = x.some([x.set.packs].flat(), "the place packs");
	return paths.map((path) => {
		const rows = x.rows(path, "rows");
		const whole = x.json(path);
		const exemptions = whole.exemptions === undefined ? [] : x.rows(path, "exemptions");
		const say = (needle, message) => x.at(path, x.line(path, needle), message);
		return { path, whole, rows, exemptions, say };
	});
}

// The modules an allow file of dependencies lets in, each with the pack it brings.
function direct(x, path) {
	if (posix.basename(path) === "go.mod") return goModules(x.text(path));
	const manifest = x.json(path);
	if (!record(manifest)) throw new NotJudged(`${path} is no manifest`);
	return Object.keys(manifest.dependencies ?? {});
}

export const ENTRIES = {
	"registry-links": (x) => {
		const path = x.set.registry;
		const rows = registry(x);
		const ids = new Set(rows.map(({ row }) => row.id));
		const families = new Set([...ids].map((id) => id.split(".")[0]));
		// Where each id stands as an id, in the file's order.
		const stands = new Map();
		for (const { row, say } of rows) {
			const lines = stands.get(row.id) ?? [];
			if (!stands.has(row.id)) stands.set(row.id, lines);
			const text = x.text(path);
			const marks = [...text.matchAll(/"id"\s*:\s*("(?:[^"\\]|\\.)*")/g)].filter((m) => JSON.parse(m[1]) === row.id);
			lines.push(marks[lines.length] ? text.slice(0, marks[lines.length].index).split("\n").length : 1);
			if (lines.length > 1) x.at(path, lines.at(-1), `${row.id}: this id stands twice: give one row another`);
			for (const [field, value] of strings(row)) {
				if (field === "id") continue;
				for (const file of claims(field, value)) {
					if (ofTree(x.files, x.submodules, file) && !held(x.files, x.submodules, file)) say(`${field} names ${file}, which is not a tracked file`);
				}
				for (const [cited] of value.matchAll(CITED)) {
					if (families.has(cited.split(".")[0]) && !ids.has(cited)) say(`${field} cites ${cited}, which is no row`);
				}
			}
		}
	},
	// What registry-check and registry-plants find is left to them: an active row with no check, and a check's plants.
	"registry-row": (x) => {
		for (const { row, say } of standing(x)) {
			const checked = filled(row.check) || row.instruction === true;
			const missing = lacking(row, { status: "a status", zero_by: "its zero_by", prevents: "the failure it prevents" });
			if (!checked && row.status !== "active") missing.push("a check, or the mark that it is an instruction");
			if (!checked && !filled(row.fixture) && !filled(row.plant)) missing.push("a fixture");
			if (missing.length) say(`a row states ${missing.join(", ")}`);
		}
	},
	"registry-owner": (x) => {
		for (const { row, say } of standing(x)) {
			const owners = [row.owner, row.card].flat().filter(filled);
			if (owners.length === 0) say("no owner: name one in owner or card");
			else if (owners.length > 1) say(`more than one owner (${owners.join(", ")}): keep one owner or card`);
		}
	},
	"registry-rung": (x) => {
		const rows = standing(x);
		for (const { row, say } of rows) {
			if (row.rung === undefined && !filled(row.check)) continue;
			if (!RUNGS.includes(row.rung)) say(`its rung is one of ${RUNGS.join(", ")}`);
		}
		const before = x.base();
		stayed(x, "registry");
		const path = x.set.registry;
		const old = own(before, path) ? x.rows(path, "rules", before) : [];
		const moved = rows.filter(({ row }) => old.some((was) => was.id === row.id && was.rung !== undefined && was.rung !== row.rung));
		if (!moved.length) return;
		const records = added(x);
		for (const { row, say } of moved) {
			if (records.some((record) => record.moves === row.id && record.to === row.rung)) continue;
			const was = old.find((other) => other.id === row.id);
			say(`its rung moved from ${was.rung} to ${row.rung ?? "none"} with no record in changes that moves it`);
		}
	},
	"registry-packs": (x) => {
		const base = new Set(registry(x).map(({ row }) => row.id));
		for (const { rows, exemptions, say } of packs(x)) {
			for (const row of rows) {
				if (base.has(row.id)) say(row.id, `${row.id}: a pack adds rows and never edits a base row: give it an id of its own`);
			}
			for (const one of exemptions) {
				const missing = [!filled(one.kind) && "a kind", !oneLine(one.reason) && "a reason of one line"].filter(Boolean);
				if (missing.length) say(one.rule ?? one.kind, `the exemption of ${one.rule ?? "a rule"} needs ${missing.join(" and ")}`);
			}
		}
	},
	"registry-pack-form": (x) => {
		const base = new Set(registry(x).map(({ row }) => row.id));
		for (const { whole, rows, exemptions, say } of packs(x)) {
			const closed = (value, keys, what) => {
				for (const [key, held] of Object.entries(value)) {
					if (!keys.includes(key)) say(key, `${what} has no field ${key}: a pack holds no expression, condition or reference`);
					else if (key !== "reason" && JSON.stringify(held).includes("${")) say(key, `${what}: ${key} holds an expression: write the value itself`);
				}
			};
			closed(Object.fromEntries(Object.entries(whole).filter(([key]) => key !== "rows" && key !== "exemptions")), PACK, "a pack");
			for (const one of exemptions) closed(one, EXEMPTION, "an exemption");
			for (const row of rows) {
				const name = filled(row.id) ? row.id : "a row";
				closed(row, ROW, name);
				const missing = ["id", "level", "check", "plant"].filter((key) => !filled(row[key]));
				if (missing.length) say(row.id ?? "rows", `${name}: a pack states for each row its ${missing.join(", ")}, as text`);
				if (row.narrows === undefined) continue;
				if (!Array.isArray(row.narrows) || !row.narrows.every(record)) {
					say("narrows", `${name}: narrows is a list of base rows, each with its reason`);
					continue;
				}
				for (const narrowed of row.narrows) {
					closed(narrowed, NARROWS, `${name} in narrows`);
					if (!base.has(narrowed.id)) say(narrowed.id ?? "narrows", `${name} narrows ${narrowed.id ?? "no id"}, which is no base row`);
					if (!oneLine(narrowed.reason)) say(narrowed.id ?? "narrows", `${name} narrows ${narrowed.id} with no reason`);
				}
			}
		}
	},
	"framework-packs": (x) => {
		const allowPath = x.set.moduleAllow;
		const allowed = x.rows(allowPath, "allow");
		const have = packs(x);
		const needed = [x.set.manifests].flat().flatMap((manifest) => direct(x, manifest).map((module) => [manifest, module]));
		x.some(needed, "the manifests, of direct requirements,");
		for (const [manifest, module] of needed) {
			const one = allowed.find((row) => row.module === module);
			if (!filled(one?.pack)) {
				const at = one ? [allowPath, x.line(allowPath, module)] : [manifest, x.text(manifest).split("\n").findIndex((line) => line.includes(module)) + 1 || 1];
				x.at(...at, `${module}: its allow record names no pack`);
				continue;
			}
			const held = have.filter((pack) => pack.whole.pack === one.pack);
			if (!held.length) x.at(allowPath, x.line(allowPath, one.pack), `${module}: the pack ${one.pack} is not there`);
			else if (!held.some((pack) => pack.rows.some((row) => filled(row.plant)))) {
				x.at(held[0].path, 1, `${one.pack}, the pack of ${module}, holds no plants`);
			}
		}
	},
	"registry-message": (x) => {
		for (const { row, say } of standing(x)) {
			if (!filled(row.check)) continue;
			const missing = lacking(row, { home: "its home", fix: "its fix" });
			if (missing.length) say(`a failing rule's message names its home and the fix: add ${missing.join(" and ")}`);
		}
	},
	"lint-off-reason": (x) => {
		for (const path of x.some([x.set.lintConfigs].flat(), "the place lintConfigs")) {
			for (const { rule, line, said } of switchedOff(path, x.text(path))) {
				if (!said) x.at(path, line, `${rule} is switched off with no reason: write the measured reason in a comment beside it`);
			}
		}
	},
	"registry-check": (x) => {
		for (const { row, say } of registry(x)) {
			if (filled(row.check) || row.instruction === true) continue;
			if (!filled(row.status)) x.skip(`${row.id} has no check and no status`);
			else if (row.status === "active") say("an active rule links its check, or is marked as an instruction");
		}
	},
	"registry-tier": (x) => {
		for (const { row, say } of registry(x)) {
			// An instruction no check runs is in no tier, and a retired rule in none.
			if (row.instruction === true && !filled(row.check)) continue;
			if (!filled(row.status)) x.skip(`${row.id} has no status`);
			if (row.status !== "active") continue;
			const missing = [!filled(row.tier) && "a tier", !(typeof row.budget_s === "number" && row.budget_s > 0) && "a time budget in seconds"].filter(Boolean);
			if (missing.length) say(`a rule names its tier and its time budget: add ${missing.join(" and ")}`);
		}
	},
	"registry-plants": (x) => {
		for (const { row, say } of registry(x)) {
			if (!filled(row.check)) continue;
			const missing = lacking(row, { plant: "a planted violation", control: "a clean control", refusal: "a refusal case" });
			if (missing.length) say(`its check needs ${missing.join(", ")}`);
		}
	},
	"registry-sides": (x) => {
		for (const { row, say } of registry(x)) {
			if (row.two_sided !== true) continue;
			if (!filled(row.level)) x.skip(`${row.id} can fail in two directions and has no level`);
			else if (row.level === "gate" && lacking(row, { plant: 1, other_plant: 1 }).length) {
				say("a rule that can fail in two directions needs both plants to be at gate level");
			}
		}
	},
	"exit-fields": (x) => {
		for (const row of allowed(x)) {
			const missing = [
				!filled(row.reason) && "a reason",
				!filled(row.exit) && "an exit",
				!filled(row.owner) && "an owner",
				!isDate(row.expires) && "an expiry",
			].filter(Boolean);
			if (missing.length) x.at(row.path, row.line, `an exception needs a reason, an exit, an owner and an expiry: add ${missing.join(", ")}`);
		}
	},
	"exit-expired": (x) => {
		const today = x.today();
		for (const row of dated(x, allowed(x), "expires", (r) => `${r.path} line ${r.line}`)) {
			if (row.expires < today) {
				x.at(row.path, row.line, `expired on ${row.expires}: remove the exception, or renew it with a new expiry and reason`);
			}
		}
	},
	"new-exemption": (x) => {
		const { path, now, old } = exemptions(x);
		stayed(x, "exemptions");
		const records = added(x);
		for (const row of now) {
			// A row narrowed to less than it held is not new.
			if (old.some((was) => was.id === row.id && was.rule === row.rule && within(row.path, was.path))) continue;
			const changed = old.some((was) => was.id === row.id);
			if (records.some((record) => record.adds === row.id || (changed && record.widens === row.id))) continue;
			x.at(path, x.line(path, row.path), `${row.id} (${row.path}): a new exemption needs a gate-change record`);
		}
	},
	"widened-exemption": (x) => {
		const { path, now, old } = exemptions(x);
		stayed(x, "exemptions");
		const records = added(x);
		for (const row of now) {
			const were = old.filter((was) => was.id === row.id);
			if (!were.length || were.some((was) => was.rule === row.rule && within(row.path, was.path))) continue;
			if (records.some((record) => record.widens === row.id)) continue;
			const [was] = were;
			const part = was.rule === row.rule ? "path" : "rule";
			x.at(path, x.line(path, row.path), `${row.id}: its rule or path changed from ${was[part]} to ${row[part]}: that needs a gate-change record`);
		}
	},
	"parked-fields": (x) => {
		each(x, "watch", "watch", "item", (row, at) => {
			if (!filled(row.trigger) || !isDate(row.recheck) || !filled(row.owner)) at("needs a trigger, a recheck date and an owner");
		});
	},
	"parked-recheck": (x) => {
		const today = x.today();
		const path = x.set.watch;
		for (const row of dated(x, x.some(x.rows(path, "watch"), path), "recheck", (r) => r.item)) {
			if (row.recheck < today) x.at(path, x.line(path, row.item), `${row.item}: recheck was due ${row.recheck}: look at the trigger, then drop the item or set a new date`);
		}
	},
	"quarantine-fields": (x) => {
		each(x, "quarantine", "quarantine", "test", (row, at) => {
			if (!filled(row.ticket) || !filled(row.owner) || !isDate(row.since) || !isDate(row.expires)) {
				at("a quarantined test needs a ticket, an owner, since and expires");
			}
		});
	},
	"quarantine-expired": (x) => {
		const today = x.today();
		const path = x.set.quarantine;
		for (const row of dated(x, x.some(x.rows(path, "quarantine"), path), "expires", (r) => r.test)) {
			if (row.expires < today) x.at(path, x.line(path, row.test), `${row.test}: quarantine ended on ${row.expires}: fix the test or delete it`);
		}
	},
	"null-metric": (x) => {
		const path = x.set.metrics;
		const { metrics } = x.json(path) ?? {};
		if (!Array.isArray(metrics)) throw new NotJudged(`${path} holds no list \`metrics\``);
		for (const metric of x.some(metrics, path)) {
			const unmeasured = filled(metric.reason);
			const held = unmeasured ? metric.value === null : typeof metric.value === "number";
			if (!held) {
				x.at(path, x.line(path, metric.name), `${metric.name}: an unmeasured metric is null with a reason, never a number`);
			}
		}
	},
	"budget-raise": (x) => {
		const before = x.base();
		const path = x.set.budgets;
		const now = budgets(x);
		stayed(x, "budgets");
		if (new Set(now.map((row) => row.id)).size < now.length) throw new NotJudged(`${path} holds two rows with one id`);
		const old = own(before, path) ? budgets(x, before) : [];
		x.some([...now, ...old], path);
		for (const was of old) {
			const row = now.find((other) => other.id === was.id);
			if (!row) {
				x.at(path, 1, `${was.id}: its row is gone: a budget only shrinks`);
				continue;
			}
			// A floor taken away is no new measure.
			const measured = typeof row.floor === "number" && (was.floor !== row.floor || was.floor_by !== row.floor_by);
			for (const key of ["limit", "cpu_limit"]) {
				if (was[key] === undefined) continue;
				if (row[key] === undefined) {
					x.at(path, x.line(path, row.id), `${row.id}: ${key} was ${was[key]} and is gone: a budget only shrinks`);
				} else if (!measured && row[key] > was[key]) {
					x.at(path, x.line(path, row.id), `${row.id}: ${key} rose from ${was[key]} to ${row[key]} with no new floor: measure again and record it`);
				}
			}
		}
	},
	"budget-margin": (x) => {
		const { margin } = x.set;
		if (typeof margin !== "number" || !(margin >= 1)) throw new NotJudged("margin is not a number of 1 or more");
		const rows = x.some(budgets(x), x.set.budgets);
		if (rows.some((row) => row.floor !== "unmeasured" && (typeof row.floor !== "number" || typeof row.limit !== "number"))) {
			throw new NotJudged(`${x.set.budgets} holds a row with no floor or limit`);
		}
		const measured = x.some(rows.filter((r) => r.floor !== "unmeasured"), `${x.set.budgets}, every floor unmeasured,`);
		for (const row of rows) if (row.floor === "unmeasured") x.skip(`${row.id} has no measured floor`);
		for (const row of measured) {
			if (row.limit > row.floor * margin) {
				x.at(x.set.budgets, x.line(x.set.budgets, row.id), `${row.id}: limit ${row.limit} is above floor ${row.floor} times ${margin}: lower it or measure a new floor`);
			}
		}
	},
	"shared-over-ceiling": (x) => {
		for (const row of x.some(ceilings(x), x.set.ceilings)) {
			const folder = posix.normalize(row.path).replace(/(.)\/$/, "$1");
			const held = Object.keys(x.files).filter((path) => within(path, folder));
			if (!held.length) x.skip(`${x.set.ceilings}: ${row.path} names no tracked file`);
			const count = held.filter((path) => path !== folder).length;
			if (count > row.max_files) {
				x.at(x.set.ceilings, x.line(x.set.ceilings, row.path), `${row.path}: ${count} files, ceiling ${row.max_files}: remove one, or raise the ceiling with a gate-change record`);
			}
		}
	},
	"shared-ceiling-raise": (x) => {
		const before = x.base();
		const now = ceilings(x);
		stayed(x, "ceilings");
		const old = own(before, x.set.ceilings) ? ceilings(x, before) : [];
		x.some([...now, ...old], x.set.ceilings);
		for (const was of old) {
			if (!now.some((row) => row.path === was.path)) {
				x.at(x.set.ceilings, 1, `${was.path}: its row is gone, its ceiling was ${was.max_files}: a ceiling only shrinks`);
			}
		}
		const records = added(x);
		for (const row of now) {
			const was = old.find((other) => other.path === row.path);
			if (!was || row.max_files <= was.max_files) continue;
			if (records.some((record) => record.raises === row.path && record.to === row.max_files)) continue;
			x.at(x.set.ceilings, x.line(x.set.ceilings, row.path), `${row.path}: ceiling rose from ${was.max_files} to ${row.max_files} with no gate-change record`);
		}
	},
	"legacy-files": (x) => {
		const before = x.base();
		const layersOf = (files) => {
			const { layers } = x.json(x.set.layout, files) ?? {};
			if (!Array.isArray(layers) || !layers.every(filled)) throw new NotJudged(`${x.set.layout} holds no list \`layers\``);
			return layers;
		};
		const layers = x.some(layersOf(x.files), x.set.layout);
		unsourced(x);
		const legacy = (path, among) => x.set.sources.some((end) => path.endsWith(end)) && !among.some((layer) => within(path, layer));
		// Legacy files that are gone: one of them with the same text is a rename.
		const old = own(before, x.set.layout) ? layersOf(before) : layers;
		const gone = new Set(Object.keys(before).filter((path) => !own(x.files, path) && legacy(path, old)).map((path) => x.baseDigest(path)));
		const sources = Object.keys(x.files).filter((path) => x.set.sources.some((end) => path.endsWith(end)));
		x.some(sources, "the tree, of source files,");
		for (const path of sources.sort()) {
			if (!legacy(path, layers) || own(before, path) || gone.delete(x.digest(path))) continue;
			x.at(path, 1, `${path}: new file on a legacy path: put it in a declared layer`);
		}
	},
};

export const check = (input) => run(ENTRIES, input, DEFAULTS);
