// gates.plants.12: a project's own scripts are linted and tested by its push hook. h holds what check.mjs reads
// its gate files with.
const TEST_FOLDER = /(^|\/)(test|tests|testdata|pairs)\//;
const HOOK = /^(hooks|\.husky|\.githooks)\/pre-push$/;
const LEFTHOOK = /^\.?lefthook[^/]*\.ya?ml$/i;
const TEST_SCRIPT = /(^|[-_.])test(\.[a-z]+)?$/;
const JS_LINTERS = /^(eslint|biome|oxlint)$/;
const CONFIG = /\.config\.[cm]js$/;
const ASKS = /^(-V|--version|--help)$/;
const INTERPRETERS = /^(node|python[0-9.]*|ruby|perl|deno|bun|tsx|ts-node|zsh|fish)$/;

// The files gragas placed and still holds: each path .gragas/lock.json names below .gragas/presets/ whose bytes have
// that row's digest. A changed file and an added one are the project's own. A lock that can't be read, or of another
// form, names none.
function placed(x) {
	try {
		const lock = JSON.parse(x.files[".gragas/lock.json"]);
		if (lock.format !== 5) return new Set();
		const held = lock.tools.filter(({ path, digest }) => path.startsWith(".gragas/presets/") && Object.hasOwn(x.files, path) && digest === `sha256:${x.digest(path)}`);
		return new Set(held.map(({ path }) => path));
	} catch {
		return new Set();
	}
}

// The pre-push section of a lefthook file, the line numbers kept.
function pushSection(text) {
	let push = false;
	return text
		.split("\n")
		.map((line) => {
			const key = /^([^\s#][^:]*):/.exec(line);
			if (key) push = key[1] === "pre-push";
			return push ? line : "";
		})
		.join("\n");
}

// The push hooks of the tree, each with the text that runs at a push.
function pushHooks(x, h) {
	return x.scanned
		.filter((p) => !h.passed(p) && (HOOK.test(p) || LEFTHOOK.test(p)))
		.sort()
		.map((path) => ({ path, text: LEFTHOOK.test(path) ? pushSection(x.files[path]) : x.files[path] }))
		.filter(({ text }) => text.trim() !== "");
}

// What one command does for the scripts: lints a kind of them, or tests them.
function does(x, h, words) {
	const program = h.program(words);
	const { name, args } = h.launched(words);
	if ((program === "shellcheck" || JS_LINTERS.test(name)) && words.some((w) => ASKS.test(w))) return;
	if (program === "shellcheck") return ["shellLint"];
	if (JS_LINTERS.test(name) && !/^(install|add)$/.test(args[0] ?? "")) return ["jsLint"];
	const rest = words.slice(h.programAt(words) + 1);
	if (program === "node" && rest.includes("--check")) return ["jsLint"];
	if (program === "node" && rest.includes("--test")) return ["test", "jsTest"];
	const run = h.testRun(words);
	if (run) return run.name === "go" ? ["test"] : ["test", "jsTest"];
	if (program === "bats") return ["test"];
	const { file } = h.started(words);
	if (Object.hasOwn(x.files, file) && (TEST_SCRIPT.test(h.basename(file)) || TEST_FOLDER.test(file))) return ["test", "jsTest"];
}

// Whether a command may run anything this check does not read.
function opaque(x, h, words) {
	const program = h.program(words);
	const at = h.programAt(words);
	if (h.unfollowed(x.files, words) || /^(make|task|just)$/.test(program) || (words[at] ?? "").startsWith("$")) return true;
	const { file, shell } = h.started(words);
	if (shell && file && !Object.hasOwn(x.files, file)) return true;
	if (program === "bun" && words[at + 1] === "run") return true;
	return INTERPRETERS.test(program) && words.slice(at + 1).some((w) => Object.hasOwn(x.files, w.replace(/^\.\//, "")));
}

// Whether a command does work this check does not read, whatever else it does.
function hides(h, segment) {
	if (/^(turbo|nx)$/.test(h.launched(segment.words).name)) return true;
	const call = h.shellcheckCall(segment);
	return Boolean(call?.named || call?.finder && h.program(segment.words) === "find");
}

export function ownScriptsGated(x, h) {
	const ours = placed(x);
	const scripts = x.scanned.filter((p) => !ours.has(p) && !h.passed(p) && !TEST_FOLDER.test(p) && !h.gateFile(p));
	const shell = scripts.some((p) => /\.(sh|bash)$/.test(p) || h.shellFirstLine(x.files[p]));
	const js = scripts.some((p) => /\.[cm]js$/.test(p) && !CONFIG.test(p));
	if (!shell && !js) return;
	const hooks = pushHooks(x, h);
	if (!hooks.length) {
		const other = x.scanned.some((p) => h.basename(p) === ".pre-commit-config.yaml" || h.basename(p) === "package.json" && /"(husky|simple-git-hooks)"/.test(x.files[p]));
		if (other) throw new h.NotJudged("the project's hooks are set by a tool this check does not read");
		x.at("hooks/pre-push", 1, "gates.plants.12: there are scripts and no push hook lints or tests them");
		return;
	}
	const done = new Set();
	const seen = new Set();
	let unread = false;
	let lost = false;
	// What cannot stop the push on the way in cannot stop it anywhere under there.
	const walk = (list, from, under) => {
		for (const segment of list) {
			const { words } = segment;
			const swallowed = Boolean(under || segment.swallowed);
			if (h.printed(words)) continue;
			unread ||= hides(h, segment);
			const did = does(x, h, words);
			if (did) {
				if (swallowed) lost = true;
				else for (const one of did) done.add(one);
				continue;
			}
			const next = h.followed(x, words);
			if (!next) unread ||= opaque(x, h, words);
			for (const handed of next ?? []) {
				const lax = Boolean(swallowed || handed.forgiven);
				const key = JSON.stringify([handed.key, lax]);
				if (seen.has(key)) continue;
				seen.add(key);
				walk(handed.commands, handed.from, lax);
			}
		}
	};
	for (const { path, text } of hooks) {
		if (h.SHARED.test(text) || h.hookScripts(path, text)) unread = true;
		walk(h.commands(path, text), path);
	}
	const missing = [];
	if (shell && !done.has("shellLint")) missing.push("lints the shell scripts");
	if (js && !done.has("jsLint")) missing.push("lints the JavaScript scripts");
	if (!done.has(js ? "jsTest" : "test")) missing.push("tests the scripts");
	if (!missing.length) return;
	if (lost) throw new h.NotJudged("a lint or test step of the push hook cannot stop it: its failure is swallowed");
	if (unread) throw new h.NotJudged("the push hook runs a program, a script, a target or a shared workflow this check does not follow");
	for (const what of missing) x.at(hooks[0].path, 1, `gates.plants.12: no step of the push hook ${what}`);
}
