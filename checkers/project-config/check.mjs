// The rulebook's checks over a project's manifest and compiler files.
// check(input) reads nothing but input: the runner reads the files and fills `before`.
import { posix } from "node:path";
import { leadsToFile, NotJudged, openInput, scanned, renamed } from "./input.mjs";

const DEFAULTS = {
	tsconfigs: ["**/tsconfig*.json"],
	manifest: "package.json",
	workspace: "pnpm-workspace.yaml",
	browsers: ".browserslistrc",
	testPlugins: ["@vitest/eslint-plugin", "eslint-plugin-playwright"],
	skip: ["**/node_modules/**", "**/dist/**"],
	"ui-kits": ["@headlessui/react", "radix-ui", "react-aria-components", "cmdk", "vaul", "@mui/*", "@radix-ui/*", "@ark-ui/*"],
};

// The options strict turns on, then those a project turns on by name.
const STRICT = [
	"alwaysStrict",
	"noImplicitAny",
	"noImplicitThis",
	"strictBindCallApply",
	"strictBuiltinIteratorReturn",
	"strictFunctionTypes",
	"strictNullChecks",
	"strictPropertyInitialization",
	"useUnknownInCatchVariables",
];
const FLAGS = [
	"strict",
	...STRICT,
	"exactOptionalPropertyTypes",
	"noFallthroughCasesInSwitch",
	"noImplicitOverride",
	"noImplicitReturns",
	"noPropertyAccessFromIndexSignature",
	"noUncheckedIndexedAccess",
	"noUncheckedSideEffectImports",
	"noUnusedLocals",
	"noUnusedParameters",
];

const own = (o, k) => Object.prototype.hasOwnProperty.call(o, k);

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

// JSON with comments and trailing commas, as the compiler reads its files.
function jsonc(text, path) {
	const bare = text.replace(/("(?:\\.|[^"\\])*")|\/\/[^\n]*|\/\*[\s\S]*?\*\//g, (_, s) => s ?? "");
	const strict = bare.replace(/("(?:\\.|[^"\\])*")|,(?=\s*[}\]])/g, (_, s) => s ?? "");
	try {
		return JSON.parse(strict);
	} catch {
		throw new NotJudged(`${path} is not JSON`);
	}
}

function lineOf(text, needle) {
	const at = text.indexOf(needle);
	return at < 0 ? 1 : text.slice(0, at).split("\n").length;
}

function manifest(x) {
	if (!own(x.files, x.set.manifest)) throw new NotJudged(`${x.set.manifest} is not there`);
	return jsonc(x.files[x.set.manifest], x.set.manifest);
}

// The compiler options of one file, after what it extends.
function options(files, path, seen = new Set()) {
	if (seen.has(path)) throw new NotJudged(`${path} extends itself`);
	seen.add(path);
	const config = jsonc(files[path], path);
	let out = {};
	for (const base of [config.extends ?? []].flat()) {
		const root = base.startsWith(".") ? posix.join(posix.dirname(path), base) : `node_modules/${base}`;
		const found = [root, `${root}.json`, `${root}/tsconfig.json`].find((p) => own(files, p));
		if (!found) throw new NotJudged(`${path} extends ${base}, which is not there`);
		out = { ...out, ...options(files, found, seen) };
	}
	return { ...out, ...config.compilerOptions };
}

function configs(x) {
	const paths = matching(x.files, x.set.tsconfigs, x.set.skip);
	if (paths.length === 0) throw new NotJudged("there is no compiler file");
	return paths;
}

const on = (opts, flag) => opts[flag] ?? (STRICT.includes(flag) ? (opts.strict ?? false) : false);

// A compiler file the settings at the merge base took, still in the tree and taken no more, is compared by nothing.
function leftOut(x) {
	if (x.had === null || x.was === null) return x.skip("the settings at the merge base can't be read");
	const old = { ...DEFAULTS, ...x.was, ...x.had };
	const now = matching(x.files, x.set.tsconfigs, x.set.skip);
	for (const path of matching(x.before, [old.tsconfigs].flat(), old.skip)) {
		if (!own(x.files, path)) x.skip(`${path} is at the merge base and is gone, so its flags are not compared`);
		else if (!now.includes(path)) x.skip(`${path} was read by the settings at the merge base and is read no more`);
	}
}

function compilerFlagsKept(x) {
	if (!x.before) throw new NotJudged("there is no merge base");
	leftOut(x);
	const both = configs(x).filter((path) => own(x.before, path));
	if (both.length === 0) throw new NotJudged("no compiler file is at both ends, so nothing is compared");
	for (const path of configs(x).filter((p) => !own(x.before, p))) x.skip(`${path} is not at the merge base, so its flags are not compared`);
	for (const path of both) {
		const was = options(x.before, path);
		const is = options(x.files, path);
		for (const flag of FLAGS) {
			if (on(was, flag) && !on(is, flag)) x.at(path, lineOf(x.files[path], `"${flag}"`), `${flag} was on and is not`);
		}
	}
}

// A reason is the comment on the flag's line or just above it, and starts with "off:".
// A line's text and its comments. A "//" inside a string starts none.
function parted(line) {
	let code = "";
	let comment = "";
	for (const [token] of line.matchAll(/"(?:\\.|[^"\\])*"|\/\*.*?(?:\*\/|$)|\/\/.*$|[\s\S]/g)) {
		if (token.startsWith("//") || token.startsWith("/*")) comment += token;
		else code += token;
	}
	return { code, comment };
}

function compilerReasons(x) {
	for (const path of configs(x)) {
		const lines = x.files[path].split("\n");
		const met = new Set();
		lines.forEach((line, i) => {
			// Every flag of the line, so that an object written on one line is read; none of a comment.
			const { code, comment } = parted(line);
			const flags = [...code.matchAll(/"(\w+)"\s*:\s*(true|false)/g)].filter((found) => FLAGS.includes(found[1]));
			if (!flags.length) return;
			for (const found of flags) if (found[2] === "false") met.add(found[1]);
			const above = [];
			for (let j = i - 1; j >= 0 && /^\s*\/\//.test(lines[j]); j--) above.push(lines[j]);
			const reason = [comment, ...above].some((t) => /(\/\/|\/\*)\s*off:\s*\S/.test(t));
			if (reason && flags.length > 1) return x.skip(`${path}:${i + 1} holds several flags and one "off:" reason: write each flag on a line of its own`);
			for (const found of flags) {
				if (found[2] === "false" && !reason) x.at(path, i + 1, `${found[1]} is off with no "off:" reason`);
				if (found[2] === "true" && reason) x.at(path, i + 1, `${found[1]} is on and still has an "off:" reason`);
			}
		});
		// A flag the compiler reads as off and no line shows: its value on another line, or behind a comment's end.
		const read = jsonc(x.files[path], path).compilerOptions ?? {};
		for (const flag of FLAGS) {
			if (read[flag] === false && !met.has(flag)) x.skip(`${path}: ${flag} is off and no line of it was read for an "off:" reason`);
		}
	}
}

// The version a manifest writes for a name, followed into the workspace's catalogue.
function written(x, name) {
	const m = manifest(x);
	const spec = m.devDependencies?.[name] ?? m.dependencies?.[name];
	if (typeof spec !== "string" || !spec.startsWith("catalog:")) return spec;
	const catalog = spec.slice("catalog:".length) || "default";
	const lines = (x.files[x.set.workspace] ?? "").split("\n");
	let inside = false;
	let named = "default";
	for (const line of lines) {
		if (/^\S/.test(line)) inside = /^catalogs?:/.test(line);
		if (!inside) continue;
		const group = /^ {2}['"]?([^'":\s]+)['"]?:\s*$/.exec(line);
		if (group) named = group[1];
		const pin = /^\s+['"]?([^'"\s]+?)['"]?:\s*['"]?([^'"\s#]+)/.exec(line);
		if (pin && pin[1] === name && named === catalog) return pin[2];
	}
	throw new NotJudged(`no ${catalog} catalogue in ${x.set.workspace} writes ${name}`);
}

function parts(version) {
	const found = /^v?(\d+)(?:\.(\d+|x|\*))?(?:\.(\d+|x|\*))?(?:-[\w.-]+)?$/.exec(version);
	if (!found) throw new NotJudged(`the version ${version} is not one the check reads`);
	return found.slice(1).map((p) => (p === undefined || p === "x" || p === "*" ? undefined : Number(p)));
}

function order(a, b) {
	for (let i = 0; i < 3; i++) if ((a[i] ?? 0) !== (b[i] ?? 0)) return (a[i] ?? 0) - (b[i] ?? 0);
	return 0;
}

// Whether a version is inside a range of comparators, carets, tildes and "||".
function inside(version, range) {
	const v = parts(version);
	return range.split("||").some((alternative) => {
		const words = alternative.trim().replace(/(>=|<=|>|<|=|\^|~)\s+/g, "$1");
		const hyphen = /^(\S+)\s+-\s+(\S+)$/.exec(words);
		const list = hyphen ? [`>=${hyphen[1]}`, `<=${hyphen[2]}`] : words.split(/\s+/).filter(Boolean);
		return list.every((word) => {
			if (word === "*" || word === "x") return true;
			const [, op = "", rest] = /^(>=|<=|>|<|=|\^|~)?(.*)$/.exec(word);
			const want = parts(rest);
			const d = order(v, want);
			const prefix = (n) => want.slice(0, n).every((p, i) => p === undefined || p === v[i]);
			if (op === ">=") return d >= 0;
			if (op === ">") return d > 0;
			if (op === "<=") return d <= 0 || (want.includes(undefined) && prefix(3));
			if (op === "<") return d < 0;
			if (op === "~") return d >= 0 && prefix(want[1] === undefined ? 1 : 2);
			if (op === "^") return d >= 0 && prefix(want[0] > 0 || want[1] === undefined ? 1 : want[1] > 0 ? 2 : 3);
			return prefix(3);
		});
	});
}

function plugins(x) {
	const found = x.set.testPlugins.map((name) => [name, written(x, name)]).filter(([, spec]) => spec !== undefined);
	if (found.length === 0) throw new NotJudged("the manifest names none of the test lint plugins");
	return found;
}

function pluginExact(x) {
	for (const [name, spec] of plugins(x)) {
		if (!/^\d+\.\d+\.\d+(-[\w.-]+)?$/.test(spec)) {
			x.at(x.set.manifest, lineOf(x.files[x.set.manifest], `"${name}"`), `${name} is written as ${spec}, not one exact version`);
		}
	}
}

// pnpm's lock file, read by its indentation: maps only, which is all these entries ask for. A line in another
// form ends the entry, and so does another version of the file than the one this was written for.
const LOCK = "pnpm-lock.yaml";
const LOCKFILE_VERSION = "9.0";

function lockFile(x, files = x.files) {
	if (!own(files, LOCK)) throw new NotJudged(`${LOCK} is not there`);
	const root = Object.create(null);
	const open = [{ indent: -1, map: root }];
	let block;
	files[LOCK].split("\n").forEach((line, i) => {
		const indent = line.search(/\S/);
		if (indent < 0 || line[indent] === "#") return;
		if (block !== undefined && indent > block) return;
		block = undefined;
		if (line.startsWith("- ", indent)) return;
		if (/^---\s*$/.test(line) && i === 0) return;
		const found = /^\s*(?:'((?:[^']|'')*)'|"([^"\\]*)"|([^'"\s][^:]*(?::(?!\s|$)[^:]*)*)):(?:\s+(.*))?$/.exec(line.trimEnd());
		if (!found) throw new NotJudged(`${LOCK}: line ${i + 1} is in a form this entry does not read`);
		const key = found[1]?.replaceAll("''", "'") ?? found[2] ?? found[3];
		const value = found[4];
		while (open.at(-1).indent >= indent) open.pop();
		if (value === undefined) {
			const map = Object.create(null);
			open.at(-1).map[key] = map;
			open.push({ indent, map });
		} else {
			if (/^[|>]/.test(value)) block = indent;
			open.at(-1).map[key] = value.replace(/^(['"])(.*)\1$/, "$2");
		}
	});
	if (root.lockfileVersion !== LOCKFILE_VERSION) throw new NotJudged(`${LOCK} is of version ${root.lockfileVersion}, not ${LOCKFILE_VERSION}`);
	return root;
}

// The version the lock file resolved for a package of the root project, without its peer suffix.
function resolved(lock, name) {
	const root = lock.importers?.["."] ?? {};
	return (root.devDependencies?.[name] ?? root.dependencies?.[name])?.version?.split("(")[0];
}

function pluginPeer(x) {
	const lock = lockFile(x);
	const version = resolved(lock, "typescript");
	if (version === undefined) throw new NotJudged(`${LOCK} resolves no TypeScript version for the root project`);
	for (const [name] of plugins(x)) {
		const key = `${name}@${resolved(lock, name)}`;
		const held = lock.packages?.[key];
		if (held === undefined) throw new NotJudged(`${LOCK} holds no package ${key}`);
		const range = held.peerDependencies?.typescript;
		if (range !== undefined && !inside(version, range)) {
			x.at(x.set.manifest, lineOf(x.files[x.set.manifest], `"${name}"`), `${name} takes TypeScript ${range}, not ${version}`);
		}
	}
}

// How many places of the two a data file can hold write the browser targets.
function places(x) {
	const out = [];
	if (manifest(x).browserslist !== undefined) out.push(x.set.manifest);
	if (own(x.files, x.set.browsers)) out.push(x.set.browsers);
	return out;
}

// Where a manifest names a package and its range.
const DEPENDENCIES = ["dependencies", "devDependencies", "peerDependencies", "optionalDependencies"];

// A caret on 0.x admits one minor only, so a shared package written that way never takes the next release.
function caretOnZero(x) {
	const shared = new Set([x.set["shared-packages"] ?? []].flat());
	if (shared.size === 0) throw new NotJudged("the place shared-packages names no package");
	const manifests = matching(x.files, ["**/package.json"], x.set.skip);
	if (manifests.length === 0) throw new NotJudged("there is no package.json");
	for (const path of manifests) {
		const held = jsonc(x.files[path], path);
		for (const section of DEPENDENCIES) {
			for (const [name, range] of Object.entries(held[section] ?? {})) {
				if (!shared.has(name)) continue;
				if (typeof range !== "string" || /^(catalog|workspace|file|link|git|https?):|^git\+/.test(range)) {
					x.skip(`${path} writes ${name} as ${JSON.stringify(range)}, which is not a range this entry reads`);
				} else if (/(^|[\s|:@])\^\s*v?0\.\d/.test(range)) {
					x.at(path, lineOf(x.files[path], `"${name}"`), `supply.bumps.5: ${name} is ${range}, a caret on 0.x, which reaches one minor only`);
				}
			}
		}
	}
}

// The families the project names, each one word: names joined by : or commas. A name ending in -, / or * is a
// prefix of names; a place takes no * or comma from a config, so those two serve an option alone.
function families(x) {
	const words = [x.set["package-families"] ?? []].flat();
	if (words.length === 0) throw new NotJudged("the place package-families names no family");
	return words.map((word) => {
		const names = word.split(/[,:]/).map((n) => n.trim());
		return { word, has: (name) => names.some((n) => (/[-/*]$/.test(n) ? name.startsWith(n.replace(/\*$/, "")) : n === name)) };
	});
}

// Every member of a family is written as one exact version, and the lock file holds one version of it.
function familyPins(x) {
	const all = families(x);
	const lock = lockFile(x);
	for (const { path, held } of manifests(x)) {
		// A peer is rightly a range: it says what the package works with, not what is installed.
		for (const section of DEPENDENCIES.filter((s) => s !== "peerDependencies")) {
			for (const [name, spec] of Object.entries(held[section] ?? {})) {
				if (!all.some((f) => f.has(name))) continue;
				if (typeof spec !== "string" || /^(catalog|workspace|file|link):/.test(spec)) x.skip(`${path} writes ${name} as ${JSON.stringify(spec)}, which is not a version this entry reads`);
				else if (!/^\d+\.\d+\.\d+(-[\w.-]+)?$/.test(spec)) x.at(path, lineOf(x.files[path], `"${name}"`), `supply.age.5: ${name} is written as ${spec}, not one exact version`);
			}
		}
	}
	const versions = new Map();
	for (const key of Object.keys(lock.packages ?? {})) {
		const cut = key.lastIndexOf("@");
		const name = key.slice(0, cut);
		if (cut > 0 && all.some((f) => f.has(name))) versions.set(name, [...(versions.get(name) ?? []), key.slice(cut + 1)]);
	}
	const known = [...versions.keys(), ...manifests(x).flatMap(({ held }) => [...declared(held, DEPENDENCIES)])];
	for (const family of all) {
		if (!known.some(family.has)) x.skip(`no manifest and no lock file holds the family ${family.word}`);
	}
	for (const [name, held] of versions) {
		if (held.length > 1) x.at(LOCK, lineOf(x.files[LOCK], name), `supply.age.5: ${name} is held in ${held.length} versions: ${held.join(", ")}`);
	}
}

// What each direct dependency of each project resolves to.
function direct(lock) {
	const out = new Map();
	for (const project of Object.values(lock.importers ?? {})) {
		for (const section of DEPENDENCIES) {
			for (const [name, held] of Object.entries(project[section] ?? {})) {
				const versions = out.get(name) ?? out.set(name, new Set()).get(name);
				versions.add(String(held.version).split("(")[0]);
			}
		}
	}
	return new Map([...out].map(([name, versions]) => [name, [...versions].sort().join(" ")]));
}

// A change moves one family at most, and every member of it that the project had and still has.
function familyMoves(x) {
	const why = renamed(x.had, "package-families", x.set["package-families"]);
	if (why) x.skip(why);
	const all = families(x);
	if (!x.before) throw new NotJudged("there is no merge base");
	const now = direct(lockFile(x));
	const old = direct(lockFile(x, x.before));
	const kept = [...now.keys()].filter((name) => old.has(name));
	const moved = [];
	for (const family of all) {
		const members = kept.filter(family.has);
		const changed = members.filter((name) => now.get(name) !== old.get(name));
		if (changed.length === 0) continue;
		moved.push(family.word);
		for (const name of members.filter((n) => !changed.includes(n))) x.at(LOCK, lineOf(x.files[LOCK], name), `supply.age.5: ${changed.join(", ")} moved and ${name} of the same family did not`);
	}
	if (moved.length > 1) x.at(LOCK, 1, `supply.age.5: one change moves ${moved.length} families: ${moved.join("; ")}`);
}

// The package manager's own key holds a new release back.
function familyAge(x) {
	if (!own(x.files, x.set.workspace)) throw new NotJudged(`${x.set.workspace} is not there`);
	const source = x.files[x.set.workspace];
	const found = /^minimumReleaseAge:[ \t]*(\d+)[ \t]*(#.*)?$/m.exec(source);
	if (!found || Number(found[1]) === 0) x.at(x.set.workspace, 1, `supply.age.5: ${x.set.workspace} sets no minimumReleaseAge over 0`);
}

// The shared modules the project requires: by name in a package.json, or in a require line of a go.mod.
function requiredShared(x) {
	const shared = [x.set["shared-packages"] ?? []].flat();
	if (shared.length === 0) throw new NotJudged("the place shared-packages names no module");
	const found = new Map();
	if (matching(x.files, ["**/package.json", "**/go.mod"], x.set.skip).length === 0) throw new NotJudged("there is no package.json or go.mod");
	for (const path of matching(x.files, ["**/package.json"], x.set.skip)) {
		const held = jsonc(x.files[path], path);
		for (const section of DEPENDENCIES) {
			for (const name of Object.keys(held[section] ?? {})) {
				if (shared.includes(name) && !found.has(name)) found.set(name, { path, line: lineOf(x.files[path], `"${name}"`) });
			}
		}
	}
	for (const path of matching(x.files, ["**/go.mod"], x.set.skip)) {
		if (x.files[path] === null) throw new NotJudged(`${path} has no text`);
		let other = false;
		x.files[path].split("\n").forEach((line, i) => {
			// The lines of an exclude, replace or retract block name no requirement.
			if (/^(exclude|replace|retract)\s*\($/.test(line.trim())) other = true;
			if (other) {
				if (line.trim() === ")") other = false;
				return;
			}
			const [first, second] = line.trim().split(/\s+/);
			const name = first === "require" ? second : first;
			const required = first === "require" || /^v\d/.test(second ?? "");
			if (required && shared.includes(name) && !found.has(name)) found.set(name, { path, line: i + 1 });
		});
	}
	return found;
}

// Each required shared module's installed copy holds a licence file, and the project lists its visibility.
function sharedLicences(x) {
	const required = requiredShared(x);
	const listed = new Map(
		[x.set["module-visibility"] ?? []].flat().map((word) => {
			// A place takes no =, so : does the same.
			const cut = Math.max(word.lastIndexOf("="), word.lastIndexOf(":"));
			const visibility = word.slice(cut + 1);
			if (cut < 1 || !["public", "private"].includes(visibility)) throw new NotJudged(`the word ${word} is not name=public or name=private`);
			return [word.slice(0, cut), visibility];
		}),
	);
	for (const name of [x.set["shared-packages"]].flat()) {
		if (!required.has(name)) x.skip(`no package.json or go.mod requires the shared package ${name}`);
	}
	for (const [name, where] of required) {
		if (!listed.has(name)) x.at(where.path, where.line, `supply.licences.5: the visibility of ${name} is not listed`);
	}
	const { path: folder, files } = x.made["shared-modules"] ?? {};
	if (typeof folder !== "string" || !Array.isArray(files)) throw new NotJudged("shared-modules was not made in this run");
	for (const [name, where] of required) {
		const under = `${folder}${name}/`;
		const held = files.filter((f) => f.path.startsWith(under)).map((f) => f.path.slice(under.length));
		if (held.length === 0) x.skip(`shared-modules holds no copy of ${name}`);
		else if (!held.some((f) => /^(licen[cs]e|copying)([.-][^/]*)?$/i.test(f))) x.at(where.path, where.line, `supply.licences.5: the installed copy of ${name} has no licence file`);
	}
}

// The projects the lock file holds, each with its manifest. One whose manifest is not tracked is said.
function projects(x, lock) {
	if (lock.importers?.["."] === undefined) throw new NotJudged(`${LOCK} holds no root project`);
	return Object.entries(lock.importers).flatMap(([folder, held]) => {
		const path = folder === "." ? x.set.manifest : posix.join(folder, "package.json");
		if (own(x.files, path)) return [{ folder, path, held, manifest: jsonc(x.files[path], path) }];
		x.skip(`${LOCK} holds the project ${folder} and ${path} is not there`);
		return [];
	});
}

const INSTALLED = DEPENDENCIES.filter((s) => s !== "peerDependencies");
const declared = (held, sections) => new Set(sections.flatMap((s) => Object.keys(held[s] ?? {})));

// The lock file's direct list of each project is what its manifest declares, both ways.
function lockedDirect(x) {
	const all = projects(x, lockFile(x));
	const read = new Set(all.map((p) => p.path));
	for (const path of matching(x.files, ["**/package.json"], x.set.skip)) {
		if (!read.has(path)) x.skip(`${path} is in no project of ${LOCK}`);
	}
	for (const { folder, path, held, manifest: m } of all) {
		const wanted = declared(m, INSTALLED);
		const locked = declared(held, DEPENDENCIES);
		// The package manager may write a peer into the list or leave it out.
		const peers = declared(m, ["peerDependencies"]);
		for (const name of wanted) {
			if (!locked.has(name)) x.at(path, lineOf(x.files[path], `"${name}"`), `supply.install.8: ${path} declares ${name} and ${LOCK} does not list it for ${folder}`);
		}
		for (const name of locked) {
			if (!wanted.has(name) && !peers.has(name)) x.at(LOCK, lineOf(x.files[LOCK], name), `supply.install.8: ${LOCK} lists ${name} for ${folder} and ${path} does not declare it`);
		}
	}
}

const SOURCE = /\.([cm]?[jt]sx?|astro|svelte|vue)$/;

// In a workspace a root dependency resolves from every package, so a package must import none of them.
function rootUnimported(x) {
	const all = projects(x, lockFile(x));
	const top = all.find((p) => p.folder === ".");
	const members = all.filter((p) => p.folder !== ".").map((p) => `${p.folder}/`);
	if (!top || members.length === 0) return;
	const sources = matching(x.files, members.map((m) => `${m}**`), x.set.skip).filter((path) => SOURCE.test(path));
	const lines = sources.flatMap((path) => x.files[path].split("\n").map((text) => ({ path, text })));
	const code = lines.filter(({ text }) => !/^\s*(\/\/|\/?\*)/.test(text));
	for (const name of declared(top.manifest, INSTALLED)) {
		const exact = name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
		const imported = new RegExp(`(\\bfrom\\s*|\\bimport\\s*\\(?\\s*|\\brequire\\s*\\(\\s*)(["'])${exact}(/[^"']*)?\\2`);
		const found = code.find(({ text }) => imported.test(text));
		if (found) x.at(top.path, lineOf(x.files[top.path], `"${name}"`), `supply.install.8: the root declares ${name}, which ${found.path} imports`);
	}
}

// Each third-party dependency resolves to one version across the projects the lock file holds.
function oneVersion(x) {
	const lock = lockFile(x);
	if (lock.importers?.["."] === undefined) throw new NotJudged(`${LOCK} holds no root project`);
	for (const [name, joined] of direct(lock)) {
		const versions = joined.split(" ").filter((v) => !/^(link|file|workspace):/.test(v));
		if (versions.length > 1) x.at(LOCK, lineOf(x.files[LOCK], name), `supply.install.9: ${name} resolves to ${versions.length} versions across the workspace: ${versions.join(", ")}`);
	}
}

// A package of the workspace is named by the workspace protocol wherever another depends on it.
function siblingLinks(x) {
	const all = projects(x, lockFile(x));
	const siblings = new Set(all.map((p) => p.manifest.name).filter((name) => typeof name === "string"));
	for (const { path, manifest: m } of all) {
		for (const section of INSTALLED) {
			for (const [name, spec] of Object.entries(m[section] ?? {})) {
				if (siblings.has(name) && !String(spec).startsWith("workspace:")) x.at(path, lineOf(x.files[path], `"${name}"`), `supply.install.9: ${name} is a package of this workspace, written as ${spec} and not workspace:`);
			}
		}
	}
}

function manifests(x) {
	const paths = matching(x.files, ["**/package.json"], x.set.skip);
	if (paths.length === 0) throw new NotJudged("there is no package.json");
	return paths.map((path) => ({ path, held: jsonc(x.files[path], path) }));
}

function esmManifests(x) {
	for (const { path, held } of manifests(x)) {
		if (held.type !== "module") x.at(path, lineOf(x.files[path], /"type"\s*:\s*"commonjs"/.exec(x.files[path])?.[0] ?? "{"), `ts.modules.3: ${path} does not say "type": "module"`);
	}
}

// Parts of a kit's scope that draw no UI part.
const NOT_A_KIT = ["@radix-ui/colors", "@radix-ui/react-icons"];

// Only the design system's own manifest may declare a UI kit.
function oneUiKit(x) {
	const kits = [x.set["ui-kits"]].flat();
	if (kits.length === 0) throw new NotJudged("the option ui-kits names no kit");
	const isKit = (name) => !NOT_A_KIT.includes(name) && kits.some((k) => (k.endsWith("*") ? name.startsWith(k.slice(0, -1)) : k === name));
	const found = manifests(x).flatMap(({ path, held }) => [...declared(held, DEPENDENCIES)].filter(isKit).map((name) => ({ path, name })));
	if (found.length === 0) return;
	const owners = [x.set["design-system"] ?? []].flat().map(glob);
	if (owners.length === 0) throw new NotJudged("the place design-system names no manifest, so a UI kit's owner is not told");
	for (const { path, name } of found) {
		if (!owners.some((o) => o.test(path))) x.at(path, lineOf(x.files[path], `"${name}"`), `web.parts.16: ${path} declares ${name}, a UI kit beside the design system`);
	}
}

// A task file's tasks, read by indentation: the name, its line and the lines of its block. A form that joins
// tasks from elsewhere (an anchor, a merge key, a flow mapping) ends the file.
const TASKFILES = ["**/Taskfile*.yml", "**/Taskfile*.yaml"];

function tasksOf(x, path) {
	if (x.files[path] === null) throw new NotJudged(`${path} has no text`);
	const tasks = [];
	let inside = false;
	let task;
	for (const [i, raw] of x.files[path].split("\n").entries()) {
		const line = raw.replace(/\r$/, "");
		if (/^\s*(#|$)/.test(line)) continue;
		if (/^\S/.test(line)) {
			inside = /^tasks:\s*(#.*)?$/.test(line);
			if (!inside && /^tasks:/.test(line)) throw new NotJudged(`${path}: tasks are not written as a block`);
			continue;
		}
		if (!inside) continue;
		if (/^\s*<<\s*:|:\s+[&*][\w-]+\s*(#.*)?$/.test(line)) throw new NotJudged(`${path}: line ${i + 1} joins tasks by an anchor`);
		const head = /^ {2}(?:"([^"]+)"|'([^']+)'|([^\s"'#][^#]*?)):(?:\s+(\S.*))?$/.exec(line);
		if (head) {
			if (head[4]?.startsWith("{") && !head[4].startsWith("{{")) throw new NotJudged(`${path}: line ${i + 1} writes a task as a flow mapping`);
			task = { name: head[1] ?? head[2] ?? head[3], line: i + 1, body: head[4] ? [head[4]] : [] };
			tasks.push(task);
		} else if (/^ {3}/.test(line) && task) task.body.push(line.trim());
		else throw new NotJudged(`${path}: line ${i + 1} is in a form this entry does not read`);
	}
	return tasks;
}

// What a task runs: a task: member, a name under deps, and a command that calls task.
function runs(task) {
	const found = [];
	let deps = false;
	const word = (value) => value.trim().replace(/^(["'])(.*)\1$/, "$2");
	for (const line of task.body) {
		if (/^(- )?[A-Za-z_]+:/.test(line) && !line.startsWith("- ")) deps = false;
		const list = /^deps:\s*\[(.*)\]\s*(#.*)?$/.exec(line);
		if (list) found.push(...list[1].split(",").map(word).filter((name) => name !== "" && !name.startsWith("{")));
		if (/^deps:\s*(#.*)?$/.test(line)) deps = true;
		for (const [, name] of line.matchAll(/\btask:\s*("[^"]*"|'[^']*'|[^\s,}\]]+)/g)) found.push(word(name));
		if (deps && /^- [^{]/.test(line) && !/^- task:/.test(line)) found.push(word(line.slice(2)));
		if (/^cmds:\s*\[.*\btask\b/.test(line)) throw new NotJudged("a list of commands written on one line calls task");
		if (/^deps:\s*\[/.test(line) && !list) throw new NotJudged("a list of deps is broken over lines");
		// A command calls task with one name, its variables aside. Any other call is refused, not guessed at.
		const command = line.replace(/^(- )?(cmd:\s*)?/, "").replace(/\s+#.*$/, "");
		const bare = word(command);
		if (/[;&|]\s*task\s/.test(bare)) throw new NotJudged(`the command ${bare} calls task after another command`);
		const called = /^task\s+(.*)$/.exec(bare);
		if (!called) continue;
		const names = called[1].trim().split(/\s+/).filter((part) => !/^[A-Za-z_]\w*=/.test(part));
		if (names.length !== 1 || !/^\w[\w:.-]*$/.test(names[0])) throw new NotJudged(`the command ${bare} is a call of task this entry does not read`);
		found.push(names[0]);
	}
	return found;
}

// Each entry reads every task file on its own.
function eachTaskfile(x, judge) {
	const paths = matching(x.files, TASKFILES, x.set.skip);
	if (paths.length === 0) throw new NotJudged("no task file is tracked");
	for (const path of paths) {
		try {
			judge(path, tasksOf(x, path));
		} catch (e) {
			if (!(e instanceof NotJudged)) throw e;
			x.skip(e.message);
		}
	}
}

function taskOnce(x) {
	eachTaskfile(x, (path, tasks) => {
		const seen = new Set();
		for (const { name, line } of tasks) {
			if (seen.has(name)) x.at(path, line, `gates.command.15: the task ${name} is declared twice`);
			seen.add(name);
		}
	});
}

// Whether a task the walk did not reach may be run all the same: a line of a reached task holds the word task and
// the name, or is a list item that is the name alone, or the name is a wildcard. The name is taken whole.
function mayRun(lines, name) {
	if (name.includes("*")) return true;
	const exact = name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
	const whole = new RegExp(`(^|[^\\w:.-])${exact}($|[^\\w:.-])`);
	const item = new RegExp(`^-\\s+(["']?)${exact}\\1\\s*(#.*)?$`);
	return lines.some((line) => item.test(line) || (/\btask\b/.test(line) && whole.test(line)));
}

function taskTiered(x) {
	const tiers = [x.set["gate-tiers"] ?? []].flat();
	if (tiers.length === 0) throw new NotJudged("the place gate-tiers names no task");
	eachTaskfile(x, (path, tasks) => {
		if (/^includes:/m.test(x.files[path])) throw new NotJudged(`${path} includes other task files`);
		const byName = new Map(tasks.map((t) => [t.name, t]));
		const open = tiers.filter((name) => byName.has(name));
		if (open.length === 0) throw new NotJudged(`${path} declares no task of the tiers`);
		const reached = new Set(open);
		while (open.length > 0) {
			for (const name of runs(byName.get(open.pop()))) {
				if (name.includes("{{")) throw new NotJudged(`${path} runs a task by a variable`);
				if (!byName.has(name) && tasks.some((t) => t.body.some((l) => l.startsWith("aliases:")))) throw new NotJudged(`${path} may call a task by an alias`);
				if (byName.has(name) && !reached.has(name)) {
					reached.add(name);
					open.push(name);
				}
			}
		}
		const lines = tasks.filter((t) => reached.has(t.name)).flatMap((t) => t.body);
		const left = tasks.filter((t) => !reached.has(t.name));
		for (const { name } of left) {
			if (mayRun(lines, name)) throw new NotJudged(`${path} may run the task ${name} in a form this entry does not read`);
		}
		for (const { name, line } of left) x.at(path, line, `gates.command.15: the task ${name} is in no tier`);
	});
}

// A generator is told by its name: a gen or generate part, whose check task has check in that place.
function generatorChecked(x) {
	let seen = 0;
	eachTaskfile(x, (path, tasks) => {
		const names = new Set(tasks.map((t) => t.name));
		const made = tasks.filter((t) => /(^|[:-])gen(erate)?($|[:-])/.test(t.name) && !/(^|[:-])check($|[:-])/.test(t.name));
		for (const { name, line } of made) {
			const parts = name.split(/([:-])/);
			const at = parts.findIndex((p) => p === "gen" || p === "generate");
			const rest = parts.filter((p, i) => i % 2 === 0 && i !== at);
			const wanted = [parts.with(at, "check").join(""), `${name}:check`, `${name}-check`];
			if (rest.length > 0) wanted.push(`${rest.join(":")}:check`, `check:${rest.join(":")}`);
			seen += 1;
			if (wanted.some((w) => names.has(w))) continue;
			if (rest.length > 0) x.at(path, line, `gates.command.15: the generator ${name} has no check task`);
			else x.skip(`${path}: the task ${name} names nothing it makes, so its check task is not told: write gen:<what> and check:<what>`);
		}
	});
	if (seen === 0) throw new NotJudged("no task has a gen or generate part in its name, as in gen:<what>");
}

function noFullList(x) {
	const tiers = [x.set["gate-tiers"] ?? []].flat();
	if (tiers.length === 0) throw new NotJudged("the place gate-tiers names no task");
	eachTaskfile(x, (path, tasks) => {
		if (!tasks.some((t) => tiers.includes(t.name))) throw new NotJudged(`${path} declares no task of the tiers`);
		const names = tasks.map((t) => t.name).filter((name) => !tiers.includes(name));
		if (names.length < 3) return;
		x.files[path].split("\n").forEach((line, i) => {
			const words = new Set(line.split(/[\s,[\]"'{}]+/));
			if (names.every((name) => words.has(name))) x.at(path, i + 1, "gates.command.15: one line names every task");
		});
	});
}

// The instruction files, and the numbered rules they hold.
function instructions(x) {
	// A link to a tracked file, as CLAUDE.md to AGENTS.md often is, is judged at that file.
	const paths = matching(x.files, ["**/AGENTS.md", "**/CLAUDE.md"], x.set.skip).filter((path) => !x.linked(path));
	if (paths.length === 0) throw new NotJudged("no instruction file is tracked");
	return paths;
}

function held(x, path) {
	if (x.files[path] === null) throw new NotJudged(`${path} has no text`);
	return x.files[path];
}

// The limit is the project's: a number and its unit, over each file. None stated is none judged.
function instructionSize(x) {
	const found = /^(\d+) (bytes|characters)$/.exec([x.set["instruction-limit"] ?? []].flat()[0] ?? "");
	if (!found) throw new NotJudged("the place instruction-limit states no number of bytes or characters");
	const [, limit, unit] = found;
	for (const path of instructions(x)) {
		const text = held(x, path);
		const size = unit === "bytes" ? Buffer.byteLength(text) : [...text].length;
		if (size > Number(limit)) x.at(path, 1, `agents.instructions.1: ${path} is ${size} ${unit}, over its limit of ${limit}`);
	}
}

// A numbered rule that names its check, as check: `name`, names a task or a tracked file.
function instructionChecks(x) {
	const tasks = new Set(matching(x.files, TASKFILES, x.set.skip).flatMap((path) => tasksOf(x, path).map((t) => t.name)));
	let named = 0;
	for (const path of instructions(x)) {
		held(x, path)
			.split("\n")
			.forEach((line, i) => {
				if (!/^\s*\d+\.\s/.test(line)) return;
				if (/\bcheck:(?!\s*`[^`]+`)/i.test(line)) x.skip(`${path} line ${i + 1} names a check in a form that is not read: write check: \`name\``);
				for (const [, name] of line.matchAll(/\bcheck:\s*`([^`]+)`/gi)) {
					named += 1;
					if (!tasks.has(name.replace(/^task /, "")) && !own(x.files, name)) x.at(path, i + 1, `agents.instructions.1: the check ${name} is no task and no tracked file`);
				}
			});
	}
	if (named === 0) throw new NotJudged("no numbered rule names a check as check: `name`");
}

// A number that code cites is a numbered rule of the root AGENTS.md.
function instructionCites(x) {
	if (!own(x.files, "AGENTS.md")) throw new NotJudged("AGENTS.md is not there");
	const numbers = new Set([...held(x, "AGENTS.md").matchAll(/^\s*(\d+)\.\s/gm)].map((m) => m[1]));
	let cited = 0;
	for (const path of x.scanned().sort()) {
		if (path.endsWith(".md") || /(^|\/)(node_modules|testdata|dist)\//.test(path)) continue;
		x.files[path].split("\n").forEach((line, i) => {
			for (const [, number] of line.matchAll(/\bAGENTS(?:\.md)?,? (?:rule|invariant) (\d+)\b/g)) {
				cited += 1;
				if (!numbers.has(number)) x.at(path, i + 1, `agents.instructions.1: AGENTS.md holds no rule ${number}`);
			}
		});
	}
	if (cited === 0) throw new NotJudged("no file cites a rule as AGENTS.md rule N");
}

// A number the project states, named as file.json#/json/pointer. It may carry a unit of time, "14 days".
const SECONDS = { seconds: 1, minutes: 60, hours: 3600, days: 86400 };

function stated(x, word) {
	// A place takes no #, so file.json:/pointer says the same.
	const [, path = "", pointer = ""] = /^(.+?)[#:]\/(.*)$/.exec(word) ?? [];
	if (path === "") throw new NotJudged(`the word ${word} is not file.json#/pointer, as in infra/budget.json#/limit`);
	if (!own(x.files, path) || x.files[path] === null) throw new NotJudged(`${path} is not there with text`);
	let value = jsonc(x.files[path], path);
	for (const key of pointer.split("/")) value = value !== null && typeof value === "object" && own(value, key) ? value[key] : undefined;
	const timed = /^(\d+) (seconds|minutes|hours|days)$/.exec(typeof value === "string" ? value : "");
	if (timed) return { path, value: Number(timed[1]) * SECONDS[timed[2]], timed: true };
	if (typeof value !== "number" || !(value >= 0)) throw new NotJudged(`${word} states no number: write a number, or one with its unit as "14 days"`);
	return { path, value, timed: false };
}

function words(x, place) {
	const found = [x.set[place] ?? []].flat();
	if (found.length === 0) throw new NotJudged(`the place ${place} is not filled`);
	return found;
}

// Each service's concurrency times its pool, summed, stays under the cluster's limit.
function connectionBudget(x) {
	const limit = stated(x, words(x, "connection-limit")[0]);
	let sum = 0;
	for (const word of words(x, "connection-users")) {
		// A place takes no *, so @ before the second file does the same.
		const factors = word.split(word.includes("*") ? "*" : /(?<=[#:]\/.*[^/])@/);
		if (factors.length !== 2) throw new NotJudged(`the word ${word} is not concurrency*pool`);
		sum += stated(x, factors[0]).value * stated(x, factors[1]).value;
	}
	if (sum >= limit.value) x.at(limit.path, 1, `postgres.client.3: the services can open ${sum} connections, not under the limit of ${limit.value}`);
}

// A test reads both session timeouts back from the server.
function sessionTimeouts(x) {
	const paths = matching(x.files, words(x, "session-tests"), x.set.skip);
	if (paths.length === 0) throw new NotJudged("no file is at the place session-tests");
	const text = paths.map((path) => held(x, path)).join("\n");
	for (const name of ["statement_timeout", "idle_in_transaction_session_timeout"]) {
		if (!new RegExp(`\\bSHOW\\s+${name}\\b`, "i").test(text)) x.at(paths[0], 1, `postgres.client.3: no test at session-tests reads ${name} back with SHOW`);
	}
}

// A processing key lives at least as long as any way a message can come back.
function keyLifetime(x) {
	const key = stated(x, words(x, "key-lifetime")[0]);
	for (const word of words(x, "return-times")) {
		const back = stated(x, word);
		if (back.timed !== key.timed) throw new NotJudged(`${word} and the key lifetime are not both written with a unit, or both without`);
		if (key.value < back.value) x.at(key.path, 1, `service.consumers.2: the key lives ${key.value}, less than the ${back.value} of ${word}`);
	}
}

// The oldest version each manifest lets the project run on is one of those the project says are supported.
function languageVersions(x) {
	const places = { go: "go-versions", node: "node-versions", python: "python-versions" };
	let seen = 0;
	const judge = (language, path, spec, line) => {
		const supported = [x.set[places[language]] ?? []].flat();
		if (supported.length === 0) return x.skip(`the place ${places[language]} names no version, so ${path} is not judged`);
		for (const range of spec.split("||")) {
			const floor = /^\s*(?:>=|\^|~=?|==?)?\s*v?(\d+(?:\.\d+)*)(?:\.[x*])?(?:\s*,?\s*<=?\s*[\d.]+)?\s*$/.exec(range);
			if (!floor) return x.skip(`${path}: the range ${spec} is not one the entry reads`);
			const ok = supported.some((v) => floor[1] === v || floor[1].startsWith(`${v}.`));
			if (!ok) x.at(path, line, `supply.install.11: ${path} allows ${language} ${floor[1]}, which is not among ${supported.join(", ")}`);
		}
	};
	for (const path of matching(x.files, ["**/go.mod", "**/package.json", "**/pyproject.toml"], x.set.skip)) {
		const text = held(x, path);
		let found;
		if (path.endsWith("go.mod")) {
			found = /^go[ \t]+(\S+)/m.exec(text);
			if (found) judge("go", path, found[1], lineAtIndex(text, found.index));
		} else if (path.endsWith(".toml")) {
			found = /^requires-python[ \t]*=[ \t]*["']([^"']*)["']/m.exec(text);
			if (found) judge("python", path, found[1], lineAtIndex(text, found.index));
		} else {
			const range = jsonc(text, path).engines?.node;
			found = typeof range === "string";
			if (range !== undefined && !found) x.skip(`${path}: engines.node is not a text`);
			if (found) judge("node", path, range, lineOf(text, '"engines"'));
		}
		if (found) seen += 1;
	}
	if (seen === 0) throw new NotJudged("no manifest states a language version");
}

const lineAtIndex = (text, index) => text.slice(0, index).split("\n").length;

// Where a command that runs the linter is written down.
const COMMANDS = ["**/Taskfile*.yml", "**/Taskfile*.yaml", "**/Makefile", "**/*.sh", "**/package.json", ".github/workflows/*.yml", ".github/workflows/*.yaml", ".github/actions/**"];
// What turns typed linting on in a flat config. A preset named disableTypeChecked turns it off.
const TYPED = /\bprojectService\b(?!\s*:\s*false\b)|\bparserOptions\s*:\s*\{(?:[^{}]|\{[^{}]*\})*?\bproject\b(?!\s*:\s*(?:false|null|undefined)\b)|(?:recommended|strict|stylistic)(?:TypeChecked|-type-checked)/;

// A script without its comments. A string is passed over first, so a glob's "/*" opens none.
const uncommented = (text) => text.replace(/("(?:\\.|[^"\\\n])*"|'(?:\\.|[^'\\\n])*'|`(?:\\.|[^`\\])*`)|\/\/.*|\/\*[\s\S]*?\*\//g, (hit, string) => string ?? hit.replace(/[^\n]/g, " "));

function cachedTypedLint(x) {
	const configs = matching(x.files, ["**/eslint.config.*"], x.set.skip);
	if (configs.length === 0) throw new NotJudged("there is no eslint.config file");
	const typed = configs.some((path) => TYPED.test(uncommented(x.files[path])));
	if (!typed) return;
	commandLines(x, (path, at, line) => {
		if (/\beslint\b(?![.-])[^&|;]*\s--cache(?![-\w]|=false)/.test(line)) x.at(path, at, "ts.lint-config.3: typed lint runs with --cache");
	});
}

// Each line of a task file, script, manifest or workflow that is no comment, with its number. A line that ends
// in a backslash is one with the next.
function commandLines(x, visit) {
	for (const path of matching(x.files, COMMANDS, x.set.skip)) {
		if (x.files[path] === null) continue;
		x.files[path].replace(/\\\r?\n/g, " \u0000").split("\n").forEach((line, i, all) => {
			const at = i + 1 + all.slice(0, i).join("").split("\u0000").length - 1;
			if (!/^\s*(#|\/\/)/.test(line)) visit(path, at, line.replaceAll("\u0000", ""));
		});
	}
}

function prunedSuppressions(x) {
	if (matching(x.files, COMMANDS, x.set.skip).length === 0) throw new NotJudged("no file that runs a command is tracked");
	commandLines(x, (path, at, line) => {
		if (/--pass-on-unpruned-suppressions(?![-\w]|=false)/.test(line)) {
			x.at(path, at, "ts.lint-config.2: a fixed finding is pruned from the suppression list, not passed over");
		}
	});
}

// The files of source that import a module of one family, grouped by `unit`. In one unit it is the one place the
// rule allows; in more, each of them is named.
function oneImporter(x, family, unit, message) {
	const sources = matching(x.files, ["**/*.go", "**/*.py", "**/*.ts", "**/*.tsx", "**/*.mts", "**/*.cts", "**/*.js", "**/*.jsx", "**/*.mjs", "**/*.cjs"], x.set.skip);
	if (sources.length === 0) throw new NotJudged("no file of source is tracked");
	const found = [];
	for (const path of sources) {
		const specifier = path.endsWith(".go") ? family.go : path.endsWith(".py") ? family.python : family.script;
		if (!specifier || x.files[path] === null) continue;
		const text = path.endsWith(".py") ? x.files[path] : uncommented(x.files[path]);
		const hit = specifier.exec(text);
		if (hit) found.push({ path, line: lineAtIndex(text, hit.index) });
	}
	if (new Set(found.map((f) => unit(f.path))).size > 1) for (const f of found) x.at(f.path, f.line, message);
}

// The module of an import or a require. An import of types alone loads nothing.
const imports = (names) => new RegExp(`(?:^[ \\t]*(?:import|export)\\s+(?!type\\b)(?:[^'";]*?\\bfrom\\s+)?|\\b(?:require|import)\\(\\s*)["'](?:${names})(?:/[^"']*)?["']`, "m");
const goImports = (names) => new RegExp(`^[ \\t]*(?:import\\s+)?(?:[\\w.]+\\s+)?"(?:${names})(?:/[^"]*)?"`, "m");

function fixturesOnce(x) {
	const family = {
		script: imports("testcontainers|@testcontainers/[\\w-]+"),
		go: goImports("github\\.com/testcontainers/testcontainers-go"),
		python: /^[ \t]*(?:from|import)[ \t]+testcontainers\b/m,
	};
	// A Go package is one place; elsewhere a file is.
	oneImporter(x, family, (path) => (path.endsWith(".go") ? posix.dirname(path) : path), "tests.isolation.3: heavy fixtures are started in more than one place");
}

function busImportedOnce(x) {
	const family = {
		script: imports("@aws-sdk/client-eventbridge|@aws-sdk/client-sns|kafkajs|nats|amqplib"),
		go: goImports("github\\.com/aws/aws-sdk-go-v2/service/(?:eventbridge|sns)|github\\.com/segmentio/kafka-go|github\\.com/nats-io/nats\\.go|github\\.com/rabbitmq/amqp091-go"),
	};
	oneImporter(x, family, (path) => posix.dirname(path), "service.outbox.1: the event bus client is imported in more than one folder");
}

// web.parts.18: a stack with templates has its typed check on a command line.
function templateTypes(x) {
	const astro = matching(x.files, ["**/*.astro"], x.set.skip);
	const tsx = matching(x.files, ["**/*.tsx"], x.set.skip);
	if (astro.length + tsx.length === 0) throw new NotJudged("no .astro or .tsx file is tracked");
	let astroChecked = false;
	let typeChecked = false;
	const read = (line) => {
		if (/\bastro\s+check\b/.test(line)) astroChecked = true;
		if (/(?<![\w./-])(?:tsc|tsgo|vue-tsc)(?![\w.-])/.test(line)) typeChecked = true;
	};
	// Of a manifest only the scripts are commands: a dependency of the compiler's name runs nothing.
	commandLines(x, (path, at, line) => {
		if (posix.basename(path) !== "package.json") read(line);
	});
	for (const path of matching(x.files, ["**/package.json"], x.set.skip)) {
		if (x.files[path] !== null) Object.values(jsonc(x.files[path], path).scripts ?? {}).forEach((line) => read(String(line)));
	}
	if (astro.length > 0 && !astroChecked) x.at(astro[0], 1, "web.parts.18: no command runs `astro check` over the .astro templates");
	if (tsx.length > 0 && !typeChecked && !astroChecked) x.at(tsx[0], 1, "web.parts.18: no command runs the type check over the .tsx templates");
}

function packageExports(x) {
	for (const { path, held } of manifests(x)) {
		if (held.private === true || typeof held.name !== "string" || held.version === undefined) continue;
		if (held.exports === undefined) {
			// A site has a name and a version too: only a manifest that says what it hands out is a library.
			if (["files", "publishConfig", "main", "module", "types"].some((k) => held[k] !== undefined)) x.at(path, lineOf(x.files[path], '"name"'), `ts.packages.1: ${held.name} is published with no exports map`);
		} else if (typeof held.exports === "object" && held.exports !== null) {
			// A null target closes its subpaths.
			for (const [key, to] of Object.entries(held.exports)) if (key.includes("*") && to !== null) x.at(path, lineOf(x.files[path], `"${key}"`), `ts.packages.1: the exports map has the wildcard subpath ${key}`);
		}
	}
}

// react.components.2: one unstyled primitive library. The others, and the old name of that one, are not declared.
const OTHER_PRIMITIVES = ["@radix-ui/*", "radix-ui", "react-aria-components", "@ark-ui/*", "@headlessui/react", "cmdk", "vaul", "@base-ui-components/react"];

function onePrimitiveLibrary(x) {
	const banned = OTHER_PRIMITIVES.map((name) => new RegExp(`^${name.replace("*", ".+")}$`));
	for (const { path, held } of manifests(x)) {
		for (const name of new Set(DEPENDENCIES.flatMap((section) => Object.keys(held[section] ?? {})))) {
			if (NOT_A_KIT.includes(name) || !banned.some((r) => r.test(name))) continue;
			x.at(path, lineOf(x.files[path], `"${name}"`), `react.components.2: ${name} is a second primitive library`);
		}
	}
}

// gates.own-rules.6: a gate reaches the code it judges by a declared entry or the built binary, never by import.
const IMPORTS = /(?:\bfrom\s*|\bimport\s*\(?\s*|\brequire\s*\(\s*)(["'])([^"'\n]+)\1/g;

function gateApart(x) {
	const gate = [x.set.gate ?? []].flat();
	if (gate.length === 0) throw new NotJudged("the place gate names no file");
	const paths = matching(x.files, gate, x.set.skip).filter((p) => /\.[cm]?[jt]sx?$/.test(p));
	if (paths.length === 0) throw new NotJudged("the place gate holds no script");
	const declared = [x.set["gate-exports"] ?? []].flat();
	const inside = [...gate, ...declared].map(glob);
	const allowed = (path) => ["", ".ts", ".tsx", ".js", ".mjs", "/index.ts", "/index.js"].some((end) => inside.some((r) => r.test(path + end)));
	const judged = matching(x.files, ["**/package.json"], x.set.skip)
		.filter((p) => !inside.some((r) => r.test(p)))
		.map((p) => ({ name: jsonc(x.files[p], p).name, dir: posix.dirname(p) }))
		.filter(({ name }) => typeof name === "string");
	// A declared export of a package is named by the import itself or by its file under the package's folder.
	const named = declared.map(glob);
	const exported = (to, { name, dir }) => named.some((r) => r.test(to)) || allowed(posix.join(dir, to.slice(name.length + 1)));
	for (const path of paths) {
		for (const hit of x.files[path].matchAll(IMPORTS)) {
			const to = hit[2];
			const reached = to.startsWith(".") ? !allowed(posix.join(posix.dirname(path), to)) : judged.some((pkg) => (to === pkg.name || to.startsWith(`${pkg.name}/`)) && !exported(to, pkg));
			if (reached) x.at(path, x.files[path].slice(0, hit.index).split("\n").length, `gates.own-rules.6: the gate imports ${to} from the code it judges`);
		}
	}
}

// ts.type-safety.8: a dependency a change adds has its own types, or a types package is in the lock.
function addedTypes(x) {
	if (!x.before || !own(x.before, x.set.manifest)) throw new NotJudged("there is no merge base manifest, so no dependency is told as added");
	const had = declared(jsonc(x.before[x.set.manifest], x.set.manifest), INSTALLED);
	const added = [...declared(manifest(x), INSTALLED)].filter((name) => !had.has(name) && !name.startsWith("@types/"));
	if (added.length === 0) return;
	const folder = x.made.installed;
	if (!folder) throw new NotJudged("the installed manifests were not made");
	// A made folder takes no link, so it holds plain copies, each read by its path in the folder: <name>/package.json.
	const made = new Map(folder.files.map((f) => [f.path.slice(folder.path.length), f.text]));
	const locked = x.files[LOCK] ?? "";
	for (const name of added) {
		const at = `${name}/package.json`;
		if (!made.has(at)) throw new NotJudged(`${name} is added and its manifest was not made`);
		const held = jsonc(made.get(at), `${folder.path}${at}`);
		const commandOnly = held.bin !== undefined && !["main", "module", "exports"].some((k) => held[k] !== undefined);
		const types = held.types ?? held.typings ?? (/"types"\s*:|\.d\.[cm]?ts"/.test(JSON.stringify(held.exports ?? {})) || made.has(`${name}/index.d.ts`) || undefined);
		const matched = locked.includes(`@types/${name.replace(/^@([^/]+)\//, "$1__")}@`);
		if (!commandOnly && !types && !matched) x.at(x.set.manifest, lineOf(x.files[x.set.manifest], `"${name}"`), `ts.type-safety.8: ${name} ships no types and the lock holds no types package for it`);
	}
}

// react.performance.2: where the router's plugin is in a Vite config, it splits the code by route.
const ROUTER_PLUGIN = /\b(?:tanstackRouter|TanStackRouterVite)\s*\(/g;

function routeSplitting(x) {
	const configs = matching(x.files, ["**/vite.config.*"], x.set.skip);
	let called = 0;
	for (const path of configs) {
		const text = uncommented(x.files[path]);
		for (const hit of text.matchAll(ROUTER_PLUGIN)) {
			called++;
			// The call's own text, to the bracket that closes it.
			let depth = 0;
			let end = hit.index + hit[0].length - 1;
			for (; end < text.length; end++) {
				if (text[end] === "(") depth++;
				else if (text[end] === ")" && --depth === 0) break;
			}
			if (!/\bautoCodeSplitting["']?\s*:\s*true\b/.test(text.slice(hit.index, end))) {
				x.at(path, text.slice(0, hit.index).split("\n").length, "react.performance.2: the router plugin is not told to split the code by route (autoCodeSplitting: true)");
			}
		}
	}
	if (called === 0) throw new NotJudged("no vite.config file calls the router's plugin");
}

export const ENTRIES = {
	"react-performance-2-splitting": routeSplitting,
	"gates-own-rules-6-imports": gateApart,
	"ts-type-safety-8-types": addedTypes,
	"react-components-2-library": onePrimitiveLibrary,
	"ts-lint-config-2-pruned": prunedSuppressions,
	"ts-lint-config-3-cache": cachedTypedLint,
	"ts-packages-1-exports": packageExports,
	"tests-isolation-3-once": fixturesOnce,
	"service-outbox-1": busImportedOnce,
	"web-parts-18": templateTypes,
	"postgres-client-3-budget": connectionBudget,
	"postgres-client-3-timeouts": sessionTimeouts,
	"service-consumers-2": keyLifetime,
	"supply-install-11-version": languageVersions,
	"agents-instructions-1-size": instructionSize,
	"agents-instructions-1-check": instructionChecks,
	"agents-instructions-1-cited": instructionCites,
	"gates-command-15-once": taskOnce,
	"gates-command-15-tier": taskTiered,
	"gates-command-15-check": generatorChecked,
	"gates-command-15-list": noFullList,
	"supply-licences-5": sharedLicences,
	"supply-age-5-pins": familyPins,
	"supply-age-5-together": familyMoves,
	"supply-age-5-age": familyAge,
	"supply-bumps-5": caretOnZero,
	"supply-install-8-lock": lockedDirect,
	"supply-install-8-root": rootUnimported,
	"supply-install-9-versions": oneVersion,
	"supply-install-9-siblings": siblingLinks,
	"ts-modules-3-type": esmManifests,
	"web-parts-16-manifest": oneUiKit,
	"ts-compiler-2": compilerFlagsKept,
	"ts-compiler-4": compilerReasons,
	"ts-lint-config-9-exact": pluginExact,
	"ts-lint-config-9-peer": pluginPeer,
	"web-tokens-21-twice": (x) => {
		const at = places(x);
		if (at.length > 1) x.at(at[0], lineOf(x.files[at[0]], '"browserslist"'), `the browser targets are written in ${at.join(" and ")}`);
	},
	"web-tokens-21-none": (x) => {
		if (places(x).length === 0) x.at(x.set.manifest, 1, `neither ${x.set.manifest} nor ${x.set.browsers} writes the browser targets`);
	},
};

export function check(input) {
	input = openInput(input);
	const findings = [];
	const notJudged = [];
	for (const { entry, options: set, places, basePlaces, baseOptions, made = {} } of input.entries) {
		const run = ENTRIES[entry];
		if (!run) {
			notJudged.push({ entry, reason: "this checker has no such entry" });
			continue;
		}
		try {
			run({
				set: { ...DEFAULTS, ...set, ...places },
				files: input.files,
				before: input.before,
				had: basePlaces,
				was: baseOptions,
				made,
				scanned: () => scanned(input),
				linked: (path) => leadsToFile(input, path),
				skip: (reason) => notJudged.push({ entry, reason }),
				at: (path, line, message) => findings.push({ entry, path, line, message }),
			});
		} catch (e) {
			// A file of another shape than the entry reads costs that entry only.
			notJudged.push({ entry, reason: e instanceof NotJudged ? e.message : `the entry could not read a file: ${e.message}` });
		}
	}
	return { findings, notJudged };
}
