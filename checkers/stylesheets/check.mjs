// The rulebook's checks over a project's stylesheets.
// check(input) reads nothing but input: the runner reads the files.
import { NotJudged, openInput } from "./input.mjs";

const DEFAULTS = {
	styles: ["**/*.css"],
	sources: ["**/*.astro", "**/*.tsx"],
	skip: ["**/node_modules/**", "**/dist/**", "**/vendor/**", "**/generated/**"],
	attribute: "data-theme",
	essential: "data-essential",
	defined: [],
};

const own = (o, k) => Object.prototype.hasOwnProperty.call(o, k);

// An option of another type would match nothing, or everything, and pass.
function typed(set) {
	for (const key of ["styles", "sources", "skip", "defined"]) {
		if (!Array.isArray(set[key]) || !set[key].every((v) => typeof v === "string")) throw new NotJudged(`the option ${key} is not a list of texts`);
	}
	for (const key of ["attribute", "essential"]) {
		if (typeof set[key] !== "string" || set[key] === "") throw new NotJudged(`the option ${key} is not a text`);
	}
	return set;
}

function glob(pattern) {
	const body = pattern
		.split(/(\*\*\/|\*\*|\*)/)
		.map((p) => (p === "**/" ? "(?:.*/)?" : p === "**" ? ".*" : p === "*" ? "[^/]*" : p.replace(/[.+?^${}()|[\]\\]/g, "\\$&")))
		.join("");
	return new RegExp(`^${body}$`);
}

function matching(files, patterns, skip) {
	const take = patterns.map(glob);
	const drop = skip.map(glob);
	return Object.keys(files)
		.filter((p) => take.some((r) => r.test(p)) && !drop.some((r) => r.test(p)))
		.sort();
}

// Blanks comments and keeps the line breaks, so that a line number still holds.
const bare = (text) => text.replace(/("(?:\\.|[^"\\\n])*"|'(?:\\.|[^'\\\n])*')|\/\*[\s\S]*?\*\//g, (m, s) => s ?? m.replace(/[^\n]/g, " "));

// Splits at a separator that is in no string and no bracket.
function split(text, separator) {
	const out = [];
	let depth = 0;
	let quote = "";
	let from = 0;
	for (let i = 0; i < text.length; i++) {
		const c = text[i];
		if (quote) {
			if (c === "\\") i++;
			else if (c === quote) quote = "";
		} else if (c === '"' || c === "'") quote = c;
		else if (c === "(" || c === "[") depth++;
		else if (c === ")" || c === "]") depth--;
		else if (c === separator && depth === 0) {
			out.push(text.slice(from, i));
			from = i + 1;
		}
	}
	out.push(text.slice(from));
	return out.map((s) => s.trim()).filter(Boolean);
}

// The style rules of a sheet, each with the at-rules around it and its declarations.
function rules(css) {
	const text = bare(css);
	const out = [];
	const stack = [];
	let from = 0;
	let line = 1;
	let start = 1;
	let quote = "";
	let depth = 0;
	const take = (to) => {
		const piece = text.slice(from, to).trim();
		from = to + 1;
		return piece;
	};
	const declare = (piece) => {
		const rule = stack.at(-1);
		const colon = piece.indexOf(":");
		if (!rule?.decls || colon < 0) return;
		const prop = piece.slice(0, colon).trim();
		rule.decls.push({ prop: prop.startsWith("--") ? prop : prop.toLowerCase(), value: piece.slice(colon + 1).trim(), line: start });
	};
	for (let i = 0; i < text.length; i++) {
		const c = text[i];
		if (c === "\n") line++;
		else if (!/\s/.test(c) && text.slice(from, i).trim() === "") start = line;
		if (quote) {
			if (c === "\\") i++;
			else if (c === quote) quote = "";
		} else if (c === '"' || c === "'") quote = c;
		else if (c === "(") depth++;
		else if (c === ")") depth--;
		else if (depth > 0) continue;
		else if (c === "{") {
			const prelude = take(i).replace(/\s+/g, " ");
			const at = stack.filter((s) => typeof s.at === "string").map((s) => s.at);
			if (prelude.startsWith("@")) {
				// An at-rule inside a rule holds declarations of that rule's selectors.
				const held = stack.findLast((s) => s.selectors);
				const inner = held && !prelude.startsWith("@keyframes") ? { selectors: held.selectors, at: [...at, prelude], decls: [], line: start } : undefined;
				if (inner && !at.some((a) => a.startsWith("@keyframes"))) out.push(inner);
				stack.push({ at: prelude, selectors: inner?.selectors, decls: inner?.decls ?? null });
			}
			else {
				const parent = stack.findLast((s) => s.selectors);
				const own = split(prelude, ",");
				const selectors = parent
					? parent.selectors.flatMap((p) => own.map((s) => (s.includes("&") ? s.replaceAll("&", p) : `${p} ${s}`)))
					: own;
				const rule = { selectors, at, decls: [], line: start };
				if (!at.some((a) => a.startsWith("@keyframes"))) out.push(rule);
				stack.push(rule);
			}
		} else if (c === "}") {
			declare(take(i));
			stack.pop();
		} else if (c === ";") declare(take(i));
	}
	// An at-rule inside a rule with no declaration of its own is no rule.
	return out.filter((r) => r.decls.length || !r.at.length);
}

function sheets(x) {
	const paths = matching(x.files, x.set.styles, x.set.skip);
	if (paths.length === 0) throw new NotJudged("there is no stylesheet");
	return paths.map((path) => ({ path, rules: rules(x.files[path]) }));
}

const seconds = (word) => {
	const found = /^(\d*\.?\d+)(ms|s)$/i.exec(word);
	return found ? Number(found[1]) / (found[2].toLowerCase() === "s" ? 1 : 1000) : undefined;
};

// A time held in a variable or worked out is not known, and counts as motion.
const longest = (value) => Math.max(0, ...split(value, ",").map((one) => (/(var|calc)\(/.test(one) ? Infinity : (one.split(/\s+/).map(seconds).find((s) => s !== undefined) ?? 0))));

// Whether a declaration starts an animation or a transition that moves.
function moves(d) {
	if (d.prop === "animation" || d.prop === "animation-name") return !/^(none|unset|initial)\b/.test(d.value);
	if (d.prop === "transition" || d.prop === "transition-duration") return longest(d.value) > 0.01;
	return false;
}

// Whether a declaration switches the named kind of motion off.
function stops(d, kind) {
	if (!d.prop.startsWith(kind)) return false;
	// A time held in a variable is not known, so it does not count as switched off.
	const short = /(^|[\s,])\d*\.?\d+m?s\b/.test(d.value) && !d.value.includes("var(") && longest(d.value) <= 0.01;
	if (d.prop === kind || d.prop === "animation-name") return /^none\b/.test(d.value) || short;
	return d.prop === `${kind}-duration` && short;
}

const reduced = (at) => at.some((a) => /prefers-reduced-motion\s*:\s*reduce/.test(a));
// A block under a second condition stops the motion only where that one holds too.
const alone = /^@media\s*((only\s+)?(screen|all)\s+and\s+)?\(\s*prefers-reduced-motion\s*:\s*reduce\s*\)$/i;
const everywhere = (at) => at.some((a) => alone.test(a)) && at.every((a) => alone.test(a) || !/^@(media|supports|container)\b/i.test(a));
const unasked = (at) => at.some((a) => /prefers-reduced-motion\s*:\s*no-preference/.test(a));

function reducedMotion(x) {
	const all = sheets(x);
	const stopped = all.flatMap((s) => s.rules.filter((r) => everywhere(r.at)));
	const element = (s) => /::?(before|after|marker|placeholder|backdrop)\b/.exec(s)?.[1] ?? "";
	// A universal selector reaches only its own kind of element, and beats a class only with !important.
	const reaches = (s, d, selector) => s === selector || (/^\*(::?(before|after|marker|placeholder|backdrop))?$/.test(s) && element(s) === element(selector) && d.value.includes("!important"));
	const covers = (selector, kind) => stopped.some((r) => r.decls.some((d) => stops(d, kind) && r.selectors.some((s) => reaches(s, d, selector))));
	for (const { path, rules: list } of all) {
		for (const r of list) {
			if (reduced(r.at) || unasked(r.at)) continue;
			for (const d of r.decls.filter(moves)) {
				const kind = d.prop.startsWith("animation") ? "animation" : "transition";
				const open = r.selectors.filter((s) => !s.includes(`[${x.set.essential}`) && !covers(s, kind));
				if (open.length) x.at(path, d.line, `${open.join(", ")}: the ${kind} still runs under reduced motion`);
			}
		}
	}
}

const system = (at) => at.map((a) => /prefers-color-scheme\s*:\s*(\w+)/.exec(a)?.[1]).find(Boolean);
const rootLevel = (selector) => /^(:root|html)?(\[[^\]]*\]|:not\([^)]*\))*$/.test(selector) && selector !== "";

// The custom properties of the default blocks, the stored-choice blocks and the system blocks.
function modes(x) {
	const attribute = new RegExp(`(?<!:not\\()\\[${x.set.attribute}=["']?([\\w-]+)["']?\\]`);
	const out = { base: new Map(), stored: new Map(), system: new Map() };
	for (const { path, rules: list } of sheets(x)) {
		for (const r of list) {
			const props = r.decls.filter((d) => d.prop.startsWith("--")).map((d) => ({ ...d, path }));
			for (const selector of r.selectors.filter(rootLevel)) {
				const chosen = attribute.exec(selector)?.[1];
				const mode = system(r.at);
				// A layer or a feature test does not take a block out of the default; a media query does.
				const plain = r.at.every((a) => /^@(layer|supports)\b/.test(a));
				const [set, name] = chosen ? [out.stored, chosen] : mode ? [out.system, mode] : plain ? [out.base, ""] : [];
				if (!set) continue;
				const held = set.get(name) ?? set.set(name, new Map()).get(name);
				for (const d of props) held.set(d.prop, d);
			}
		}
	}
	return out;
}

function modeInDefault(x) {
	const { base, stored, system: os } = modes(x);
	const defaults = base.get("") ?? new Map();
	for (const block of [...stored.values(), ...os.values()]) {
		for (const [prop, d] of block) {
			if (!defaults.has(prop)) x.at(d.path, d.line, `${prop} is set by a mode block and not by the default block`);
		}
	}
}

function storedChoice(x) {
	const { stored, system: os } = modes(x);
	for (const [mode, block] of os) {
		for (const [prop, d] of block) {
			if (!stored.get(mode)?.has(prop)) x.at(d.path, d.line, `${prop} follows the system's ${mode} and no stored choice sets it`);
		}
	}
}

function prefix(x) {
	const parameters = place(x, "ui-parameters");
	const source = x.files[parameters];
	let declared;
	try {
		declared = JSON.parse(source).styles;
	} catch {
		throw new NotJudged(`${parameters} is not JSON`);
	}
	if (!declared?.scope) throw new NotJudged(`${parameters} declares no scoping mechanism`);
	if (typeof declared.scope !== "string") throw new NotJudged(`${parameters}: the scoping mechanism is not a text`);
	if (declared.scope !== "prefix") throw new NotJudged(`${parameters}: the scoping mechanism ${declared.scope} is not one this entry checks; it checks "prefix"`);
	if (!declared.prefix) throw new NotJudged(`${parameters} declares no prefix`);
	const global = sheets(x).filter((s) => !s.path.endsWith(".module.css"));
	if (global.length === 0) throw new NotJudged("there is no stylesheet but module sheets");
	for (const { path, rules: list } of global) {
		for (const r of list) {
			for (const selector of r.selectors) {
				const first = /\.(-?[_a-zA-Z][\w-]*)/.exec(selector.replace(/\[[^\]]*\]|"[^"]*"|'[^']*'/g, ""))?.[1];
				if (first && !first.startsWith(declared.prefix)) x.at(path, r.line, `.${first} does not start with ${declared.prefix}`);
			}
		}
	}
}

// Every custom property defined, and every place one is read.
function tokens(x, files = x.files) {
	const defined = new Map();
	const reads = [];
	const paths = matching(files, [...x.set.styles, ...x.set.sources], x.set.skip.filter((s) => s !== "**/generated/**"));
	if (files === x.files && paths.length === 0) throw new NotJudged("there is no stylesheet or component");
	for (const path of paths) {
		bare(files[path])
			.split("\n")
			.forEach((text, i) => {
				for (const m of text.matchAll(/(?<![\w-])(--[\w-]+)\s*["']?\s*:/g)) {
					if (!defined.has(m[1])) defined.set(m[1], { path, line: i + 1 });
				}
				for (const m of text.matchAll(/var\(\s*(--[\w-]+)\s*([,)])/g)) reads.push({ name: m[1], fallback: m[2] === ",", path, line: i + 1 });
			});
	}
	return { defined, reads };
}

// The names defined that nothing reads, each with where it is defined.
function unread({ defined, reads }) {
	const read = new Set(reads.map((r) => r.name));
	return [...defined].filter(([name]) => !read.has(name));
}

// The one file a place names. Where a file lies is never a default.
function place(x, name) {
	const named = [x.set[name] ?? []].flat();
	if (named.length !== 1) throw new NotJudged(`the place ${name} does not name one file`);
	if (!own(x.files, named[0])) throw new NotJudged(`${named[0]} is not there`);
	return named[0];
}

const HEX = /^#(?:[0-9a-f]{3,4}|[0-9a-f]{6}|[0-9a-f]{8})$/i;
const sixOrEight = (value) => {
	const digits = value.slice(1).toLowerCase();
	return digits.length < 6 ? [...digits].map((d) => d + d).join("") : digits;
};
// --warn-strong in CSS and WarnStrong in Go are one role.
const roleName = (name) => name.replace(/[^a-z0-9]/gi, "").toLowerCase();

// The colours of the default block of the generated stylesheet, a var() followed to its value.
function cssColours(x, path) {
	const props = new Map();
	for (const r of rules(x.files[path])) {
		const plain = r.at.every((a) => /^@(layer|supports)\b/.test(a));
		if (!plain || !r.selectors.some((s) => s === ":root" || s === "html")) continue;
		for (const d of r.decls) if (d.prop.startsWith("--")) props.set(d.prop, d);
	}
	const out = new Map();
	for (const [prop, d] of props) {
		let value = d.value;
		for (let seen = 0; seen < 8; seen++) {
			const read = /^var\(\s*(--[\w-]+)\s*\)$/.exec(value)?.[1];
			if (!read) break;
			value = props.get(read)?.value ?? "";
		}
		if (/^(rgba?|hsla?|hwb|lab|lch|oklab|oklch|color|light-dark|color-mix)\(/i.test(value)) throw new NotJudged(`${path}: ${prop} is a colour that is not written in hex`);
		if (HEX.test(value)) out.set(roleName(prop), { name: prop, value: sixOrEight(value), line: d.line });
	}
	if (out.size === 0) throw new NotJudged(`${path} holds no colour in its default block`);
	return out;
}

// The exported colour constants of the generated Go file. A colour written any other way ends the reading.
function goColours(x, path) {
	const out = new Map();
	bare(x.files[path])
		.split("\n")
		.forEach((text, i) => {
			if (/^\s*\/\//.test(text) || !/["`]#[0-9a-fA-F]{3,8}["`]/.test(text)) return;
			const found = /^\s*(?:(?:const|var)\s+)?([A-Z]\w*)(?:\s+[\w.]+)?\s*=\s*(?:[\w.]+\()?"(#[0-9a-fA-F]+)"\)?\s*(?:\/\/.*)?$/.exec(text);
			if (!found || !HEX.test(found[2])) throw new NotJudged(`${path}: line ${i + 1} holds a colour in a form this entry does not read`);
			out.set(roleName(found[1]), { name: found[1], value: sixOrEight(found[2]), line: i + 1 });
		});
	if (out.size === 0) throw new NotJudged(`${path} holds no colour constant`);
	return out;
}

function generated(x) {
	const css = place(x, "tokens-css");
	const go = place(x, "tokens-go");
	const web = cssColours(x, css);
	const terminal = goColours(x, go);
	// InkLight and InkDark beside --ink are one role written once a mode, which this entry does not compare.
	for (const [role, at] of terminal) {
		if (!web.has(role) && web.has(role.replace(/(light|dark)$/, ""))) throw new NotJudged(`${go}: ${at.name} is a constant of one mode, which this entry does not read`);
	}
	return { css: { path: css, roles: web }, go: { path: go, roles: terminal } };
}

function roleNames(x) {
	const { css, go } = generated(x);
	for (const [here, there] of [[css, go], [go, css]]) {
		for (const [role, at] of here.roles) {
			if (!there.roles.has(role)) x.at(here.path, at.line, `${at.name} is a colour role that ${there.path} does not have`);
		}
	}
}

function roleValues(x) {
	const { css, go } = generated(x);
	if (![...go.roles.keys()].some((role) => css.roles.has(role))) throw new NotJudged("no role stands in both files");
	for (const [role, at] of go.roles) {
		const web = css.roles.get(role);
		if (web && web.value !== at.value) x.at(go.path, at.line, `${at.name} is #${at.value} and ${web.name} is #${web.value}`);
	}
}

// A stylesheet the settings at the merge base took, still in the tree and taken no more, is compared by nothing.
function leftOut(x) {
	if (x.had === null || x.was === null) return x.skip("the settings at the merge base can't be read");
	// Neither is there where the runner hands over no settings of the merge base.
	if (x.had === undefined && x.was === undefined) return;
	const old = { ...DEFAULTS, ...x.was, ...x.had };
	// The files tokens() reads: the generated ones too.
	const taken = (files, set) => matching(files, [set.styles, set.sources].flat(), set.skip.filter((s) => s !== "**/generated/**"));
	const now = taken(x.files, x.set);
	for (const path of taken(x.before, old)) {
		if (own(x.files, path) && !now.includes(path)) x.skip(`${path} was read by the settings at the merge base and is read no more`);
	}
}

export const ENTRIES = {
	"web-accessibility-5": reducedMotion,
	"web-tokens-11-override": storedChoice,
	"web-tokens-11-mode": modeInDefault,
	"web-tokens-13": prefix,
	"web-tokens-19-names": roleNames,
	"web-tokens-19-values": roleValues,
	"web-tokens-17-undefined": (x) => {
		const { defined, reads } = tokens(x);
		for (const r of reads) {
			if (!r.fallback && !defined.has(r.name) && !x.set.defined.includes(r.name)) x.at(r.path, r.line, `${r.name} is read and nothing defines it`);
		}
	},
	"web-tokens-17-unread": (x) => {
		if (!x.before) throw new NotJudged("there is no merge base");
		leftOut(x);
		const themed = matching(x.files, x.set.styles, x.set.skip).find((p) => /@theme\b|@tailwind\b|@import\s+["']tailwindcss/.test(bare(x.files[p])));
		if (themed) throw new NotJudged(`${themed} makes theme classes of the tokens, and class reads are not followed`);
		const now = unread(tokens(x));
		// Only what the change leaves unread is found: a name unread at the merge base is not its doing.
		const old = new Set(unread(tokens(x, x.before)).map(([name]) => name));
		for (const [name, at] of now) if (!old.has(name)) x.at(at.path, at.line, `${name} is defined and nothing reads it`);
	},
};

export function check(input) {
	input = openInput(input);
	const findings = [];
	const notJudged = [];
	for (const { entry, options, places, basePlaces, baseOptions } of input.entries) {
		const run = ENTRIES[entry];
		if (!run) {
			notJudged.push({ entry, reason: "this checker has no such entry" });
			continue;
		}
		// An entry's name starts with its rule's id, and so does every message it writes.
		const rule = entry.split("-", 3).join(".");
		const written = { ...options, ...places };
		const read = new Set();
		try {
			const set = new Proxy(typed({ ...DEFAULTS, ...written }), {
				get(all, key) {
					if ((key === "styles" || key === "sources") && own(written, key)) read.add(key);
					return all[key];
				},
			});
			run({ set, files: input.files, before: input.before, had: basePlaces, was: baseOptions, skip: (reason) => notJudged.push({ entry, reason }), at: (path, line, message) => findings.push({ entry, path, line, message: `${rule}: ${message}` }) });
			// A pattern the project wrote that matches no file judges nothing.
			for (const key of read) {
				for (const pattern of written[key].filter((p) => !matching(input.files, [p], []).length)) notJudged.push({ entry, reason: `the ${key} pattern ${pattern} matches nothing` });
			}
		} catch (e) {
			// A file of another shape than the entry reads costs that entry only.
			notJudged.push({ entry, reason: e instanceof NotJudged ? e.message : `the entry could not read a file: ${e.message}` });
		}
	}
	return { findings, notJudged };
}
