// The checks of what a release's own presets and scripts are proved by.
// check(input) reads nothing but input: it starts no program and reads no disk.

const PRESET_TOOLS = new Set(["ast-grep", "eslint", "golangci-lint", "html-validate", "stylelint"]);
const ROWS = /^rulebook\/.+\/rules\/[^/]+\.jsonl$/;

function rows(files, notJudged) {
	const out = [];
	for (const [path, text] of files) {
		if (!ROWS.test(path)) continue;
		text.split("\n").forEach((line, at) => {
			if (!line.trim()) return;
			try {
				const row = JSON.parse(line);
				for (const binding of row.bindings ?? []) out.push({ path, line: at + 1, rule: row.id, binding });
			} catch {
				notJudged.push({ path, reason: `line ${at + 1} is not JSON` });
			}
		});
	}
	return out;
}

// planted: a bound row of a linter has a pair with a bad and a good side.
function planted(files, all) {
	const found = [];
	for (const { path, line, rule, binding } of all) {
		if (!PRESET_TOOLS.has(binding.tool) || !(binding.rung > 0)) continue;
		const folder = `rulebook/pairs/${rule}/${binding.pair}/`;
		const sides = [...files.keys()].filter((p) => p.startsWith(folder)).map((p) => p.slice(folder.length));
		const has = (side) => sides.some((p) => p.startsWith(`${side}.`) || p.startsWith(`${side}/`));
		if (!has("bad") || !has("good")) {
			found.push({ path, line, message: `${rule}: ${binding.tool} ${binding.entry} has no planted bad side and clean side` });
		}
	}
	return found;
}

const BAN_ENTRY = /^(no-restricted-[a-z-]+|depguard|forbidigo)(:|$)/;
const BANNED = ["selector", "name", "group", "regex", "property", "object", "pkg", "pattern", "p"];
const SAID = ["message", "desc", "msg"];
const LISTS = ["paths", "patterns", "deny", "forbid", "rules", "globals"];

// unsaid counts the bans in options that give no words naming what to use instead.
function unsaid(value) {
	if (typeof value === "string") return 1;
	if (Array.isArray(value)) return value.reduce((n, v) => n + unsaid(v), 0);
	if (value === null || typeof value !== "object") return 0;
	if (BANNED.some((k) => k in value)) {
		return SAID.some((k) => typeof value[k] === "string" && value[k].trim()) ? 0 : 1;
	}
	return Object.entries(value).reduce((n, [k, v]) => n + (LISTS.includes(k) || (typeof v === "object" && !Array.isArray(v)) ? unsaid(v) : 0), 0);
}

// bansNamed: every ban a row ships says what to use instead.
function bansNamed(files, all) {
	return all
		.filter(({ binding }) => BAN_ENTRY.test(binding.entry) && binding.options !== undefined && unsaid(binding.options) > 0)
		.map(({ path, line, rule, binding }) => ({ path, line, message: `${rule}: a ban of ${binding.entry} has no message naming what to use instead` }));
}

const LINTS = /(^|\s)(shellcheck|eslint|golangci-lint|node\s+--check)(\s|$)/;
const TESTS = /(^|\s)(node\s+--test|go\s+test)(\s|$)/;
const HANDS_ON = /(^|\s)(make|task)(\s|$)/;

// scriptsGated: the hook that runs at push lints and tests the scripts.
function scriptsGated(files, notJudged) {
	const scripts = [...files.keys()].filter((p) => /\.(mjs|sh)$/.test(p) && !/(^|\/)(test|testdata|pairs)\//.test(p));
	if (scripts.length === 0) return [];
	const path = "hooks/pre-push";
	const hook = files.get(path);
	if (hook === undefined) return [{ path, line: 1, message: "there are scripts and no hook lints or tests them at push" }];
	const said = hook.split("\n").map((l) => l.replace(/(^|\s)#.*$/, "$1")).join("\n").split("\n");
	const missing = [["lints", LINTS], ["tests", TESTS]].filter(([, step]) => !said.some((l) => step.test(l)));
	if (missing.length === 0) return [];
	if (said.some((l) => HANDS_ON.test(l))) {
		notJudged.push({ path, reason: "the hook hands on to a make or task target, which is not read" });
		return [];
	}
	return missing.map(([word]) => ({ path, line: 1, message: `no step of the push hook ${word} the scripts` }));
}

// over runs a check of the book's rows. No row at all is a wrong input, not a clean one.
function over(of, files, all, notJudged) {
	if (all.length === 0) notJudged.push({ reason: "the input holds no row of the rulebook" });
	return of(files, all);
}

const ENTRIES = {
	"preset-planted": (files, all, notJudged) => over(planted, files, all, notJudged),
	"preset-bans-named": (files, all, notJudged) => over(bansNamed, files, all, notJudged),
	"own-scripts-gated": (files, all, notJudged) => scriptsGated(files, notJudged),
};

export function check({ entries, files }) {
	const tree = new Map(Object.entries(files));
	const findings = [];
	const notJudged = [];
	const all = rows(tree, notJudged);
	for (const { entry } of entries) {
		if (!Object.prototype.hasOwnProperty.call(ENTRIES, entry)) {
			notJudged.push({ entry, reason: "no such entry" });
			continue;
		}
		findings.push(...ENTRIES[entry](tree, all, notJudged).map((f) => ({ entry, ...f })));
	}
	return { findings, notJudged };
}
