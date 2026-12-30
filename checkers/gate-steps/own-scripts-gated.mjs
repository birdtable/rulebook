// gates.plants.12: a project's own scripts are linted and tested by its push hook. h holds what check.mjs reads
// its gate files with.
const TEST_FOLDER = /(^|\/)(test|tests|testdata|pairs)\//;
const HOOK = /^(hooks|\.husky|\.githooks)\/pre-push$/;
const LEFTHOOK = /^\.?lefthook[^/]*\.ya?ml$/i;
const TEST_SCRIPT = /(^|[-_.])test(\.[a-z]+)?$/;
const JS_LINTERS = /^(eslint|biome|oxlint)$/;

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
	if (program === "shellcheck") return ["shellLint"];
	const { name, args } = h.launched(words);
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
	return program === "node" && words.slice(at + 1).some((w) => Object.hasOwn(x.files, w.replace(/^\.\//, "")));
}

export function ownScriptsGated(x, h) {
	const scripts = x.scanned.filter((p) => !h.passed(p) && !TEST_FOLDER.test(p) && !h.gateFile(p));
	const shell = scripts.some((p) => /\.(sh|bash)$/.test(p) || h.shellFirstLine(x.files[p]));
	const js = scripts.some((p) => /\.[cm]js$/.test(p));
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
	const walk = (list, from) => {
		for (const { words, swallowed } of list) {
			if (h.printed(words)) continue;
			const did = does(x, h, words);
			if (did) {
				if (swallowed) lost = true;
				else for (const one of did) done.add(one);
				continue;
			}
			const next = h.followed(x, words);
			if (!next) unread ||= opaque(x, h, words);
			for (const handed of next ?? []) {
				if (seen.has(handed.key)) continue;
				seen.add(handed.key);
				walk(handed.commands, handed.from);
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
