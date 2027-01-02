// The rulebook's checks of the steps a project's gate runs and of its line ends.
// check(input) reads nothing but input: it starts no program and reads no disk.
// Gate files are read line by line, not as YAML; what that cannot settle is notJudged.
import { NotJudged, openInput, scanned } from "./input.mjs";
import { ownScriptsGated } from "./own-scripts-gated.mjs";
import { runnerFlagsOnce } from "./runner-flags.mjs";

const own = (o, k) => Object.prototype.hasOwnProperty.call(o, k);
const basename = (path) => path.slice(path.lastIndexOf("/") + 1);
const passed = (path) => path.split("/").slice(0, -1).some((d) => ["testdata", "vendor", "third_party", "node_modules"].includes(d));
const shellFirstLine = (text) => /^#!\s*(\S*\/)?(env\s+(-\S+\s+)*)?(sh|bash|dash|ksh)(\s|$)/.test(text.split("\n", 1)[0]);

const HOOKS = /^(\.?lefthook[^/]*\.ya?ml|Taskfile[^/]*\.ya?ml)$/i;
const gateFile = (path) =>
	!passed(path) &&
	(HOOKS.test(basename(path)) || /^\.github\/(workflows|actions)\/.*\.ya?ml$/.test(path) || /^(hooks|\.husky|\.githooks)\/[^.]+$/.test(path));
const unread = (path) => !passed(path) && /^(Makefile|GNUmakefile|[^/]*\.mk|justfile|Justfile|\.pre-commit-config\.ya?ml)$/.test(basename(path));
const releaseFile = (path) => !passed(path) && /^\.?goreleaser[^/]*\.ya?ml$/.test(basename(path));

const uncommented = (line) => line.replace(/(^|\s)#.*$/, "$1");

// commands answers the command segments of a file, each with its line, its words,
// whether a pipe feeds it and whether its failure is swallowed.
function commands(path, text) {
	if (basename(path) === "package.json") {
		let scripts;
		try {
			scripts = JSON.parse(text).scripts ?? {};
		} catch {
			throw new NotJudged(`${path} is not JSON`);
		}
		return Object.entries(scripts).flatMap(([name, script]) => segments(String(script), 1).map((s) => ({ ...s, script: name })));
	}
	const lines = /\.ya?ml$/.test(path) ? yamlCommands(path, joined(text)) : joined(text).map(([number, line]) => [number, line.trim()]);
	const forgiven = /^\s*(-\s+)?(continue-on-error|ignore_error):\s*true\b/m.test(text);
	return lines.flatMap(([number, line]) => segments(line, number)).map((s) => (forgiven ? { ...s, swallowed: true } : s));
}

// joined answers the uncommented lines that are not blank, a backslash joining
// a line to the next, each with its number.
function joined(text) {
	const out = [];
	const all = text.split("\n");
	for (let i = 0; i < all.length; i++) {
		const at = i;
		let line = uncommented(all[i]);
		while (/\\\s*$/.test(line) && i + 1 < all.length) line = line.replace(/\\\s*$/, " ") + uncommented(all[++i]).trim();
		if (line.trim()) out.push([at + 1, line]);
	}
	return out;
}

const RUNS = new Set(["run", "cmd", "sh", "script"]);
const BLOCK = /^[|>][-+0-9]*$/;
const unquoted = (value) => value.trim().replace(/^(["'])(.*)\1$/, "$2");

// yamlCommands answers the lines of a YAML file that are commands: the values of
// run, cmd, sh and script, the bare items and block lines under them and under
// cmds, and in a task file a task written short. No other key's value is one.
function yamlCommands(path, lines) {
	const out = [];
	const taskFile = /^Taskfile/i.test(basename(path));
	let under; // the command key whose lines follow
	let outer; // the cmds list it stands in
	let skipped; // the column of another key's block
	let tasks = false;
	let taskColumn;
	for (const [n, [number, line]] of lines.entries()) {
		const at = indent(line);
		const item = /^\s*-(\s|$)/.test(line);
		if (skipped !== undefined) {
			if (at > skipped) continue;
			skipped = undefined;
		}
		if (under?.literal && at > under.column) {
			// A folded block is one command line.
			if (under.folded && under.last) under.last[1] += ` ${line.trim()}`;
			else out.push((under.last = [number, line.trim()]));
			continue;
		}
		const past = (block) => at < block.column || at === block.column && !item;
		if (under && (under.literal || past(under))) under = undefined;
		if (outer && past(outer)) outer = undefined;
		under ??= outer;
		const keyed = /^(\s*(?:-\s+)?)([^-\s][^#]*?):(?:\s+(.*))?$/.exec(line);
		if (!keyed) {
			if (under) out.push([number, unquoted(line.trim().replace(/^-\s+/, ""))]);
			continue;
		}
		const column = keyed[1].length;
		const key = keyed[2];
		const value = (keyed[3] ?? "").trim();
		if (column === 0) {
			tasks = taskFile && key === "tasks";
			taskColumn = undefined;
		} else if (tasks) {
			taskColumn ??= column;
		}
		const short = tasks && column === taskColumn && (value !== "" ? !BLOCK.test(value) && !/^[[{&*]/.test(value) : /^\s*-/.test(lines[n + 1]?.[1] ?? ""));
		if (RUNS.has(key) || key === "cmds" || short) {
			if (key === "cmds") outer = { column, literal: false };
			if (BLOCK.test(value)) under = { column, literal: true, folded: value.startsWith(">") };
			else {
				const flow = key === "cmds" && /^\[(.*)\]$/.exec(value);
				for (const command of flow ? flow[1].split(",") : [value]) out.push([number, unquoted(command)]);
				under = { column, literal: false };
			}
		} else if (BLOCK.test(value)) {
			skipped = column;
		}
	}
	return out;
}

// A separator within quotes separates nothing.
const PIECES = /"(?:[^"\\]|\\.)*"|'[^']*'|&&|\|\||\$\(|[;|`]|[^"'&|;`$]+|./g;
const SEPARATOR = /^(&&|\|\||\$\(|[;|`])$/;

// lost is a command whose failure stops nothing: one piped on, one a condition
// asks about, or one whose || goes on without failing.
function lost(words, parts, i) {
	if (parts[i + 1] === "|" || /^(if|elif|while|until)$/.test(words[0]) && words[1] !== "!") return true;
	let next = i + 1;
	while (parts[next] === "&&") next += 2;
	if (parts[next] !== "||") return false;
	return !/\b(exit|return)\b(?!\s+0\b)|\bfalse\b/.test(parts.slice(next + 1).join(""));
}

function segments(line, number) {
	const parts = [""];
	for (const piece of line.match(PIECES) ?? []) {
		if (SEPARATOR.test(piece)) parts.push(piece, "");
		else parts[parts.length - 1] += piece;
	}
	const out = [];
	for (let i = 0; i < parts.length; i += 2) {
		const words = parts[i].trim().split(/\s+/).map((w) => w.replace(/^["'(]+|["')]+$/g, "")).filter(Boolean);
		if (!words.length) continue;
		out.push({
			line: number,
			words,
			piped: parts[i - 1] === "|",
			substituted: parts[i + 1] === "$(" || parts[i + 1] === "`",
			swallowed: lost(words, parts, i),
		});
	}
	return out;
}

// The words that may stand before a program: the runners, and the shell's own
// words before a command.
const RUNNERS = new Set(["env", "exec", "time", "sudo", "xargs", "if", "then", "else", "elif", "do", "while", "until", "!", "{"]);

// programAt answers where a segment's program stands, past NAME=value words,
// runners and their flags.
function programAt(words) {
	let i = 0;
	while (i < words.length) {
		if (/^[A-Za-z_]\w*=/.test(words[i])) i++;
		else if (RUNNERS.has(words[i])) {
			i++;
			while (words[i]?.startsWith("-")) i += /^-[InPLu]$/.test(words[i]) ? 2 : 1;
		} else if (words[i] === "timeout") {
			i++;
			while (words[i]?.startsWith("-")) i += /^-[ks]$/.test(words[i]) ? 2 : 1;
			i++;
		} else break;
	}
	return i;
}

const program = (words) => basename(words[programAt(words)] ?? "");
const printed = (words) => /^(echo|printf)$/.test(program(words));
const bare = (word) => word.replace(/^\.\//, "");

// started answers the file a command runs: its program, or what a shell is given.
function started(words) {
	let at = programAt(words);
	if (/^(sh|bash|source|\.)$/.test(words[at] ?? "")) {
		at++;
		while (words[at]?.startsWith("-")) at++;
		return { file: bare(words[at] ?? ""), shell: true };
	}
	return { file: bare(words[at] ?? ""), shell: false };
}

// goToolName is the tool `go tool` runs: the first word, from at, after its
// flags. The value of -modfile may stand in its own word.
function goToolName(words, at) {
	while (words[at]?.startsWith("-")) at += /^--?modfile$/.test(words[at]) ? 2 : 1;
	return words[at];
}

// unfollowed is a command that may run anything: a file of the tree, a program
// built from it, or a script of a package manager.
function unfollowed(files, words) {
	if (printed(words)) return false;
	const at = programAt(words);
	const start = words[at] ?? "";
	const name = basename(start);
	if (start.startsWith("./") || /[./]/.test(start) && own(files, start)) return true;
	if (name === "go") {
		if (words[at + 1] === "run") return words.slice(at + 2).some((w) => w === "." || w.startsWith("./"));
		return words[at + 1] === "tool" && !words.includes("golangci-lint") && goToolName(words, at + 2) !== "go-analyzers";
	}
	return /^(npm|pnpm|yarn)$/.test(name) && !/^(ci|install|i)?$/.test(words[at + 1] ?? "");
}

// scriptRun answers the package script a command names.
function scriptRun(words) {
	const at = programAt(words);
	if (/^(npm|pnpm|yarn)$/.test(basename(words[at] ?? ""))) return words[at + 1] === "run" ? words[at + 2] : words[at + 1];
}

// packaged is a command naming a script of a package.json that is read already.
function packaged(files, words) {
	const script = scriptRun(words);
	if (script === undefined) return false;
	return Object.keys(files).some((p) => {
		if (basename(p) !== "package.json" || passed(p)) return false;
		try {
			return own(JSON.parse(files[p]).scripts ?? {}, script);
		} catch {
			return false;
		}
	});
}

const VALUED = new Set(["-e", "-i", "-f", "-s", "-S", "-o", "-P", "-W", "--exclude", "--include", "--format", "--shell", "--severity", "--enable", "--source-path"]);

const SHARED = /^\s+uses:\s*\S+\.ya?ml(@|\s|$)/m;
// lefthook's scripts lie under .lefthook/, where no line names their path.
const hookScripts = (path, text) => /^\.?lefthook/i.test(basename(path)) && /^\s*(-\s+)?scripts?:/m.test(text);

// shellcheckCall answers what a segment says of shellcheck: undefined for
// nothing, {named} for a mention that is no readable call, {finder} for a call
// whose files come from elsewhere, {paths} for a call on plain paths and globs.
function shellcheckCall({ words, piped, substituted }) {
	if (printed(words)) return;
	const at = programAt(words);
	if (program(words) === "find" && words.some((w, i) => /^-exec(dir)?$/.test(w) && basename(words[i + 1] ?? "") === "shellcheck")) return { finder: true };
	if (basename(words[at] ?? "") !== "shellcheck") {
		if (!words.some((w) => /shellcheck/.test(w) && !w.startsWith("-shellcheck="))) return;
		const asked = program(words) === "which" || program(words) === "command" && words.includes("-v");
		return asked || words.some((w) => /^(install|add)$/.test(w)) ? { installed: true } : { named: true };
	}
	if (piped || substituted || words.slice(0, at).includes("xargs")) return { finder: true };
	const paths = [];
	for (let i = at + 1; i < words.length; i++) {
		const word = words[i];
		if (/^\d*[<>]/.test(word)) break;
		if (VALUED.has(word)) i++;
		else if (!word.startsWith("-")) paths.push(word.replace(/^\.\//, ""));
	}
	if (!paths.length || paths.some((p) => /[$`{}]|\*\*/.test(p))) return { finder: true };
	return { paths };
}

const glob = (pattern) =>
	new RegExp(`^${pattern.replace(/[.+^${}()|\\]/g, "\\$&").replace(/\*/g, "[^/]*").replace(/\?/g, "[^/]")}$`);

// A path pattern in which ** also crosses folders.
const deepGlob = (pattern) =>
	new RegExp(`^${pattern.split(/(\*\*\/|\*\*|\*)/).map((s) => (s === "**/" ? "(?:.*/)?" : s === "**" ? ".*" : s === "*" ? "[^/]*" : s.replace(/[.+?^${}()|[\]\\]/g, "\\$&"))).join("")}$`);

function shellLinted(x) {
	const paths = x.scanned.slice().sort();
	const scripts = paths.filter((p) => !passed(p) && shellFirstLine(x.files[p]));
	if (!scripts.length) return;
	const queue = paths.filter((p) => gateFile(p) || basename(p) === "package.json" && !passed(p));
	const seen = new Set(queue);
	const calls = [];
	const swallowed = [];
	const runs = []; // the package scripts named, each with the script naming it
	let named = paths.some((p) => unread(p) && x.files[p].split("\n").some((l) => /shellcheck/.test(uncommented(l))));
	let missing;
	let installed = false;
	let moved = false;
	let opaque = false;
	for (const path of queue) {
		const text = x.files[path];
		if (/^\s*-?\s*(root|working-directory|dir):/m.test(text)) moved = true;
		if (SHARED.test(text) || hookScripts(path, text)) opaque = true;
		if (/^\s*(-\s+)?uses:.*shellcheck/m.test(text)) named = true;
		for (const segment of commands(path, text)) {
			const { words } = segment;
			if (program(words) === "cd") moved = true;
			if (!printed(words)) runs.push([segment.script, scriptRun(words)]);
			const call = shellcheckCall(segment);
			if (call?.installed) installed = true;
			else if (call?.named) named = true;
			else if (call) (segment.swallowed ? swallowed : calls).push({ ...call, script: segment.script });
			if (printed(words)) continue;
			const { file, shell } = started(words);
			const followed = own(x.files, file) && (shell || shellFirstLine(x.files[file]));
			if (followed && !seen.has(file)) {
				seen.add(file);
				queue.push(file);
			}
			if (shell && !followed && /^[\w./-]+$/.test(file)) missing = file;
			if (!followed && !packaged(x.files, words) && unfollowed(x.files, words)) opaque = true;
		}
	}
	const reached = new Set();
	for (let more = true; more; ) {
		more = false;
		for (const [from, name] of runs) {
			if (name === undefined || reached.has(name) || from !== undefined && !reached.has(from)) continue;
			reached.add(name);
			more = true;
		}
	}
	const live = calls.filter((c) => c.script === undefined || reached.has(c.script));
	const idle = calls.filter((c) => !live.includes(c));
	const readable = live.filter((c) => c.paths);
	const covers = readable.flatMap((c) => c.paths).map(glob);
	const uncovered = scripts.filter((script) => !covers.some((p) => p.test(script)));
	if (readable.length) {
		if (moved) throw new NotJudged("a root, a working directory or a cd moves the paths of a shellcheck command");
		if (!uncovered.length) return;
	}
	if (live.some((c) => c.finder)) throw new NotJudged("a shellcheck command takes its files from a pipe, xargs, a substitution, -exec or a variable");
	if (swallowed.length) throw new NotJudged("a shellcheck command cannot stop the gate: its failure is swallowed");
	if (named || installed && !readable.length) throw new NotJudged("shellcheck is named in a form this check cannot read");
	if (missing !== undefined) throw new NotJudged(`the gate calls ${missing}, which is not there to read`);
	if (opaque) throw new NotJudged("the gate runs a program, a script or a shared workflow this check does not follow");
	const uncalled = idle.some((c) => !c.paths || c.paths.map(glob).some((p) => uncovered.some((s) => p.test(s))));
	if (uncalled) throw new NotJudged("shellcheck stands in a package.json script that no gate is seen to call");
	for (const script of uncovered) x.at(script, 1, `${script} is linted by no shellcheck step`);
}

// Git settles text and eol each by itself; of the lines for * the last that
// speaks of one of them holds for it.
function lineEnds(x) {
	let eol = false;
	let textOff = false;
	for (const line of (x.files[".gitattributes"] ?? "").split("\n")) {
		const [pattern, ...attributes] = line.trim().split(/\s+/);
		if (pattern !== "*") continue;
		for (const attribute of attributes) {
			if (/^eol=(lf|crlf)$/.test(attribute)) eol = true;
			else if (attribute === "-eol" || attribute === "!eol") eol = false;
			else if (attribute === "-text" || attribute === "binary") textOff = true;
			else if (/^(text(=.*)?|!text)$/.test(attribute)) textOff = false;
		}
	}
	if (!eol && !textOff) x.at(".gitattributes", 1, "line ends are not fixed for every path");
}

const goCommand = (words, verb) => {
	if (program(words) !== "go") return false;
	let i = programAt(words) + 1;
	while (words[i] === "-C") i += 2;
	return verb.every((v, n) => words[i + n] === v);
};

// wrapped is a go command behind a program this check does not know.
const wrapped = (words, verb) => !printed(words) && program(words) !== "go" && words.some((w, i) => i > programAt(words) && w === "go" && verb.every((v, n) => words[i + 1 + n] === v));

const goModules = (x) => Object.keys(x.files).filter((p) => basename(p) === "go.mod" && !passed(p));

function moduleSums(x) {
	if (!goModules(x).length) return;
	const gates = Object.keys(x.files).filter(gateFile).sort();
	if (!gates.length) throw new NotJudged("there is no gate file to read");
	let elsewhere = gates.some((p) => SHARED.test(x.files[p]) || hookScripts(p, x.files[p]));
	let swallowed = false;
	for (const path of gates) {
		for (const { words, swallowed: lost } of commands(path, x.files[path])) {
			if (goCommand(words, ["mod", "verify"])) {
				if (!lost) return;
				swallowed = true;
			}
			const start = words[programAt(words)] ?? "";
			if (wrapped(words, ["mod", "verify"]) || unfollowed(x.files, words)) elsewhere = true;
			if (/^(make|just)$/.test(start) || /^(sh|bash)$/.test(start) && words.length > 1) elsewhere = true;
			if (start === "task" && !gates.some((p) => /^Taskfile/i.test(basename(p)))) elsewhere = true;
		}
	}
	if (swallowed) throw new NotJudged("go mod verify cannot stop the gate: its failure is swallowed");
	if (elsewhere) throw new NotJudged("the gate calls a shared workflow, a Makefile, a script or a program of its own");
	x.at(gates[0], 1, "no step of the gate runs go mod verify");
}

const SMALL = new Set(["386", "arm", "mips", "mipsle"]);
const indent = (line) => line.length - line.trimStart().length;

// envScopes answers each GOARCH an env: mapping sets, with the lines of the step,
// job, task or file it holds for.
function envScopes(text) {
	const all = text.split("\n").map(uncommented);
	const out = [];
	for (let e = 0; e < all.length; e++) {
		const head = /^(\s*(?:-\s+)?)env:\s*(\{.*\})?\s*$/.exec(all[e]);
		if (!head) continue;
		const at = head[1].length;
		let value = /GOARCH:\s*(\$\{\{.*?\}\}|[^,}\s]+)/.exec(head[2] ?? "")?.[1].replace(/^(["'])(.*)\1$/, "$2");
		for (let i = e + 1; i < all.length && (!all[i].trim() || indent(all[i]) > at); i++) {
			const set = /^\s*GOARCH:\s*(.*?)\s*$/.exec(all[i]);
			if (set) value = set[1].replace(/^(["'])(.*)\1$/, "$2");
		}
		if (value === undefined) continue;
		let from = e;
		// An env that opens its list item starts there; another reaches back over its siblings.
		if (!/^\s*-\s/.test(all[e])) {
			while (from > 0 && (!all[from - 1].trim() || indent(all[from - 1]) >= at)) from--;
			if (from > 0 && /^\s*-\s/.test(all[from - 1]) && all[from - 1].indexOf("-") + 2 === at) from--;
		}
		let to = e;
		while (to + 1 < all.length && (!all[to + 1].trim() || indent(all[to + 1]) >= at)) to++;
		out.push({ value, from: from + 1, to: to + 1 });
	}
	return out;
}

const SETS_SMALL = /\bGOARCH\s*[:?]?=\s*["']?(386\b|arm\b|mips(le)?\b|\$)/;

// releaseBuilds answers each build of a GoReleaser file as its line and lines: a
// file with no builds has the one build of the defaults.
function releaseBuilds(all) {
	const head = all.findIndex((l) => /^builds:/.test(l));
	if (head < 0) return [{ line: 1, lines: [] }];
	const builds = [];
	let dash;
	for (let i = head + 1; i < all.length && !/^[^\s-]/.test(all[i]); i++) {
		if (/^\s*-/.test(all[i])) dash ??= indent(all[i]);
		if (/^\s*-/.test(all[i]) && indent(all[i]) === dash) builds.push({ line: i + 1, lines: [] });
		builds.at(-1)?.lines.push(all[i]);
	}
	return builds;
}

// listedUnder answers the values of a key: a list on its line, or below it.
function listedUnder(all, i, value) {
	const flow = /^\[(.*)\]$/.exec(value);
	if (flow) return flow[1].split(",").map(unquoted);
	const out = [];
	for (let j = i + 1; value === "" && j < all.length && /^(\s*-\s+[^:]+|\s*)$/.test(all[j]); j++) {
		if (all[j].trim()) out.push(unquoted(all[j].replace(/^\s*-\s+/, "")));
	}
	return out;
}

// ownKeys answers a build's keys at its own column, each with its line.
function ownKeys(lines) {
	const column = /^\s*(-\s+)?/.exec(lines[0] ?? "")[0].length;
	return lines.flatMap((l, i) => {
		const key = /^(\s*(?:-\s+)?)([^\s:]+):\s*(.*?)\s*$/.exec(l);
		return key && key[1].length === column ? [{ key: key[2], value: key[3], i }] : [];
	});
}

// defaultsTo386 is a build whose targets are GoReleaser's own and hold 386.
function defaultsTo386(lines) {
	const keys = ownKeys(lines);
	if (keys.some(({ key, value }) => key === "goarch" || key === "targets" || key === "skip" && value === "true" || key === "builder" && value !== "go")) return false;
	const goos = keys.find(({ key }) => key === "goos");
	if (!goos) return true;
	return listedUnder(lines, goos.i, goos.value).some((os) => /^(linux|windows|freebsd|openbsd|netbsd)$|[$*{]/.test(os));
}

function vet32(x) {
	if (!goModules(x).length) return;
	const built = new Map();
	const vetted = new Set();
	const unsure = new Map();
	let open;
	// vets is true for a vet run, and a reason for one that cannot be counted.
	const arch = (value, path, line, vets) => {
		if (/[$*{]/.test(value)) open = `${path} sets GOARCH by a variable or a matrix`;
		else if (SMALL.has(value)) {
			if (vets === true) vetted.add(value);
			else if (vets) unsure.set(value, vets);
			else if (!built.has(value)) built.set(value, { path, line });
		}
	};
	const files = x.scanned.slice().sort();
	for (const path of files.filter((p) => !passed(p) && !gateFile(p) && (unread(p) || basename(p) === "package.json" || shellFirstLine(x.files[p])))) {
		if (x.files[path].split("\n").some((l) => SETS_SMALL.test(uncommented(l)))) open = `${path} sets GOARCH and is not read`;
	}
	for (const path of files.filter(gateFile)) {
		if (x.files[path].split("\n").some((l) => l.includes("GITHUB_ENV") && /\bGOARCH=/.test(uncommented(l)))) open = `${path} sets GOARCH for the later steps`;
		const found = commands(path, x.files[path]);
		const scopes = envScopes(x.files[path]);
		for (const { words, line, swallowed } of found) {
			if (printed(words)) continue;
			const at = programAt(words);
			const lints = (i) => basename(words[i] ?? "") === "golangci-lint" && words[i + 1] === "run";
			const run = goCommand(words, ["vet"]) || lints(at) || goCommand(words, ["tool"]) && words.some((w, i) => lints(i));
			let vets = run;
			if (run && swallowed) vets = "a vet run cannot stop the gate: its failure is swallowed";
			else if (!run && (wrapped(words, ["vet"]) || words.some((w, i) => i > at && lints(i)))) vets = "a vet run stands behind a program this check does not know";
			const inline = words.find((w) => w.startsWith("GOARCH="));
			const values = inline ? [inline.slice(7).replace(/^["']|["']$/g, "")] : scopes.filter((s) => line >= s.from && line <= s.to).map((s) => s.value);
			if (inline && words[0] === "export") open = `${path} exports GOARCH`;
			for (const value of values) arch(value, path, line, vets);
		}
		for (const s of scopes) arch(s.value, path, s.from, false);
	}
	for (const path of files.filter(releaseFile)) {
		const all = x.files[path].split("\n").map(uncommented);
		for (let i = 0; i < all.length; i++) {
			const head = /^\s*(?:-\s+)?(goarch|targets):\s*(.*?)\s*$/.exec(all[i]);
			if (!head) continue;
			for (const value of listedUnder(all, i, head[2])) {
				if (head[1] === "goarch") arch(value, path, i + 1, false);
				else if (/^go_/.test(value)) open = `${path} names a set of targets`;
				else arch(/[$*{]/.test(value) ? value : (value.split("_")[1] ?? ""), path, i + 1, false);
			}
		}
		for (const { line, lines } of releaseBuilds(all)) {
			if (ownKeys(lines).some(({ key }) => key === "<<")) open = `${path} takes a build's keys from an anchor`;
			else if (defaultsTo386(lines)) arch("386", path, line, false);
		}
	}
	const without = [...built].filter(([a]) => !vetted.has(a));
	open ??= without.map(([a]) => unsure.get(a)).find(Boolean);
	if (open !== undefined) throw new NotJudged(open);
	for (const [a, { path, line }] of without) x.at(path, line, `built for ${a} and not vetted for it`);
}

// A go statement in code, with comments and strings taken out first.
const NOT_CODE = /\/\/[^\n]*|\/\*[\s\S]*?\*\/|"(?:[^"\\\n]|\\.)*"|`[^`]*`|'(?:[^'\\\n]|\\.)*'/g;
// go is a keyword, so the word in what is left starts a goroutine.
const GO_STATEMENT = /\bgo\b/;

// A target of the root's own Makefile: what it needs and its recipe. A recipe's
// $(MAKE) is make, and another variable stays one word.
function makeTarget(text, name) {
	const found = { needs: [], lines: [], forgiven: false, there: false };
	let inside = false;
	let open = 0;
	let pending = false;
	for (const line of text.replace(/\\\n\t?/g, " ").split("\n")) {
		const branch = /^ *(ifn?eq|ifn?def|else|endif)\b/.exec(line);
		if (branch) {
			open += branch[1].startsWith("if") ? 1 : branch[1] === "endif" ? -1 : 0;
			pending = inside;
			continue;
		}
		const rule = /^([^\s#:=][^#:=]*?)\s*::?(?!=)([^;#]*)(;.*)?/.exec(line);
		if (rule) {
			inside = rule[1].split(/\s+/).includes(name);
			if (!inside) continue;
			found.there = true;
			pending = false;
			if (open > 0) found.unsure = "a conditional";
			found.needs.push(...rule[2].split(/\s+/).filter((w) => w && w !== "|"));
			if (rule[3]) found.lines.push(rule[3].slice(1));
		} else if (inside && line.startsWith("\t")) {
			if (pending) found.unsure = "a conditional";
			const [, prefix, command] = /^\s*([-@+]*)(.*)$/.exec(line);
			if (prefix.includes("-")) found.forgiven = true;
			found.lines.push(command);
		} else if (line.trim() && !line.startsWith("#")) {
			inside = false;
		}
	}
	const body = found.lines.join("\n").replace(/\$[({]MAKE[)}]/g, "make").replace(/\$[({](\w+)[)}]/g, "$$$1");
	return { ...found, commands: commands("Makefile", body) };
}

// A task of the root's own Taskfile: the tasks it calls and its commands.
function taskTarget(text, name) {
	const all = text.split("\n");
	const top = all.findIndex((l) => /^tasks:\s*$/.test(l));
	const column = top < 0 ? 0 : indent(all.slice(top + 1).find((l) => l.trim() && !l.trim().startsWith("#")) ?? "");
	const at = all.findIndex((l, i) => i > top && column > 0 && indent(l) === column && l.trim().replace(/^(["'])(.*?)\1:/, "$2:").split(/\s/)[0] === `${name}:`);
	if (top < 0 || at < 0) return { there: false };
	let end = at + 1;
	while (end < all.length && (!all[end].trim() || indent(all[end]) > column)) end++;
	const block = all.slice(at, end).join("\n");
	const needs = [...block.matchAll(/^\s*(?:-\s+)?task:\s*["']?([\w.:-]+)/gm)].map((m) => m[1]);
	for (const m of block.matchAll(/^\s*deps:\s*\[([^\]]*)\]/gm)) needs.push(...m[1].split(",").map((w) => unquoted(w)).filter(Boolean));
	const elsewhere = /^\s*dir:/m.test(block) ? "another folder" : undefined;
	const unsure = elsewhere ?? (/^\s*deps:\s*$/m.test(block) ? "a list of deps" : undefined);
	const forgiven = /^\s*(-\s+)?ignore_error:\s*true\b/m.test(block);
	return { there: true, needs, unsure, forgiven, commands: commands("Taskfile.yml", `tasks:\n${block}`) };
}

const FILES = { make: ["GNUmakefile", "makefile", "Makefile"], task: ["Taskfile.yml", "Taskfile.yaml", "taskfile.yml", "taskfile.yaml"] };

// called answers whether the targets a make or task call names run the detector,
// and says by name what cannot be followed. It goes one step past the first target.
function called(x, tool, names, depth) {
	const path = FILES[tool].find((p) => own(x.files, p));
	if (!path) return { unread: `${tool}, with no ${{ make: "Makefile", task: "Taskfile" }[tool]} at the root` };
	const text = x.files[path];
	const set = tool === "make" ? /^\s*(export\s+)?GOFLAGS\s*[:+?]?=.*-race\b/m : /GOFLAGS\s*:.*-race\b/;
	if (set.test(text)) return { unread: `GOFLAGS set in ${path}` };
	const odd = names.find((name) => !/^[\w][\w.:-]*$/.test(name));
	if (odd) return { unread: `${tool} ${odd}, which is no plain target name` };
	let unread;
	for (const name of names) {
		const said = `${tool} ${name}`;
		const target = tool === "make" ? makeTarget(text, name) : taskTarget(text, name);
		if (!target.there) {
			unread = `${said}, and ${path} has no such target${/^(-?include|includes:)/m.test(text) ? " of its own, only what it includes" : ""}`;
			continue;
		}
		if (target.unsure === "a conditional" || target.unsure === "another folder") {
			unread = `${said}, which has ${target.unsure}`;
			continue;
		}
		const inner = runs(x, target.commands.map((c) => ({ ...c, swallowed: c.swallowed || target.forgiven })), depth + 1);
		if (inner.held) return inner;
		// A target that only needs or calls others is followed into them.
		const next = target.needs.length ? (depth < 1 ? called(x, tool, target.needs, depth + 1) : { unread: `${said}, which calls further than is followed` }) : {};
		if (next.held) return target.forgiven ? { unread: "a race run whose failure is swallowed" } : next;
		unread = inner.unread ?? next.unread ?? (target.unsure && `${said}, which has ${target.unsure}`) ?? unread;
	}
	return { unread };
}

// runs reads commands for a go test with -race.
function runs(x, list, depth, moved) {
	let unread;
	for (const { words, swallowed } of list) {
		if (printed(words)) continue;
		const race = words.some((w) => w === "-race" || w === "-race=true" || /^GOFLAGS=.*-race\b/.test(w));
		const tool = program(words);
		const variable = (w) => w.startsWith("$") || w.includes("{{");
		if (tool === "cd" || tool === "pushd") moved = true;
		if (goCommand(words, ["test"])) {
			if (race && !swallowed) return { held: true };
			if (race) unread = "a race run whose failure is swallowed";
			else if (words.some(variable)) unread = "a go test whose flags are a variable";
		} else if (!race && (tool === "make" || tool === "task") && depth < 2) {
			const names = words.slice(programAt(words) + 1);
			let inner;
			if (moved) inner = { unread: `${words.join(" ")} from another folder` };
			else inner = names.length ? called(x, tool, names, depth) : { unread: `${tool} with no target named` };
			if (inner.held && !swallowed) return inner;
			unread = inner.held ? "a race run whose failure is swallowed" : (inner.unread ?? unread);
		} else if (race || variable(words[programAt(words)] ?? "") || /^(make|task|just)$/.test(tool) || started(words).shell || unfollowed(x.files, words)) {
			unread = `the command ${words.join(" ")}`;
		}
	}
	return { unread };
}

// raceRelease holds that the release gate's files run the tests with -race. The
// files are the project's to name: a place named that holds no such command is red.
function raceRelease(x) {
	const starts = (p) => p.endsWith(".go") && !p.endsWith("_test.go") && !passed(p) && GO_STATEMENT.test(x.files[p].replace(NOT_CODE, " "));
	if (!x.scanned.some(starts)) return;
	const patterns = x.places?.releaseGate;
	if (!patterns?.length) throw new NotJudged("the place releaseGate is not filled");
	const matches = patterns.map(deepGlob);
	const files = x.scanned.filter((p) => matches.some((m) => m.test(p))).sort();
	let unread;
	for (const path of files) {
		const text = x.files[path];
		if (SHARED.test(text)) unread = "a shared workflow";
		const found = runs(x, commands(path, text), 0, /^\s*(-\s+)?working-directory:/m.test(text));
		if (found.held) return;
		unread = found.unread ?? unread;
		if (/GOFLAGS\s*:.*-race\b/.test(text)) unread = "GOFLAGS set beside the command";
	}
	if (unread) throw new NotJudged(`the release gate may run the race detector through ${unread}, which this check does not follow`);
	x.at(files[0] ?? patterns[0], 1, "go.concurrency.6: the project starts goroutines and the release gate runs no go test -race");
}

// The flags that make a program pass over what it found, or over having had nothing to read.
const SOFTENS = /^(--exit-zero|--issues-exit-code=0|--exit-code=0|--passWithNoTests|--pass-with-no-tests|--no-error-on-unmatched-pattern|--if-present)$/;
const SOFTENS_NEXT = /^--(issues-)?exit-code$/;
const FORGIVES = /^\s*(?:-\s+)?(continue-on-error|ignore_error):\s*["']?([^"'\s]+)/;

// A command a recipe may let fail without a gate passing over anything: one that only clears up.
const tidies = (words) =>
	/^(rm|rmdir|mkdir|kill|pkill|killall)$/.test(program(words)) ||
	/^(docker|podman)$/.test(program(words)) && /^(rm|rmi|stop|kill)$/.test(words[programAt(words) + 1] ?? "");

// Whether a flag has nothing to read by design where it stands: the files a hook hands over, or one of many packages.
const expected = (flag, words) =>
	flag === "--no-error-on-unmatched-pattern"
		? words.some((w) => /^\{(staged_|push_|all_)?files\}$/.test(w))
		: flag === "--if-present" && words.some((w) => /^(-r|--recursive|-ws|--workspaces)$/.test(w));

// softenedGate holds that no gate file switches off a failure of its own.
function softenedGate(x) {
	const files = x.scanned
		.filter((p) => gateFile(p) || !passed(p) && /^(package\.json|Makefile|GNUmakefile|[^/]*\.mk)$/.test(basename(p)))
		.sort();
	if (!files.length) throw new NotJudged("there is no gate file to read");
	let unsure;
	let found = false;
	const red = (path, line, what) => {
		found = true;
		x.at(path, line, `gates.plants.5: ${what} lets the gate pass over a failure`);
	};
	for (const path of files) {
		const text = x.files[path];
		const make = /(^|\/)(Makefile|GNUmakefile|[^/]*\.mk)$/.test(path);
		if (/\.ya?ml$/.test(path)) {
			for (const [number, line] of joined(text)) {
				const [, key, value] = FORGIVES.exec(line) ?? [];
				if (value === "true") red(path, number, `${key}: true`);
				else if (value !== undefined && value !== "false") unsure = `${key} in ${path} is ${value}, which is not read`;
			}
		}
		const list = make
			? joined(text).flatMap(([number, line]) => {
					const parts = segments(line.trim().replace(/^[@+-]+/, ""), number);
					if (/^\t[@+]*-/.test(line) && !parts.every((p, i) => parts[i - 1]?.substituted || tidies(p.words))) red(path, number, "a recipe line that starts with -");
					return parts;
				})
			: commands(path, text);
		for (const { words, line } of list) {
			if (printed(words)) continue;
			const flag = words.find((w, i) => SOFTENS.test(w) || SOFTENS_NEXT.test(w) && words[i + 1] === "0");
			if (flag && !expected(flag, words)) red(path, line, flag);
		}
	}
	if (!found && unsure) throw new NotJudged(unsure);
}

// The words that stand before a tool a package manager starts.
const LAUNCHERS = new Set(["npm", "npx", "pnpm", "yarn", "bunx", "exec", "dlx", "--"]);
function launched(words) {
	let at = programAt(words);
	while (LAUNCHERS.has(basename(words[at] ?? "")) || words[at]?.startsWith("-")) at++;
	return { name: basename(words[at] ?? "").replace(/@.*$/, ""), args: words.slice(at + 1) };
}

const TASK = /(^|[,:])(test|e2e)($|,)/;
const PICKS = /^(--filter|-F|--projects|-p|--exclude)$/;

// namesTest answers whether a turbo or nx command names a test task. A filter or a project of that name is no task,
// and nx without run or run-many takes its task first.
function namesTest(name, args) {
	const flagged = args.some((w, i) => /^(--targets?|-t)$/.test(w) && TASK.test(args[i + 1] ?? "") || /^(--targets?|-t)=/.test(w) && TASK.test(w.slice(w.indexOf("=") + 1)));
	if (flagged) return true;
	if (name === "nx" && !/^(run|run-many|affected)$/.test(args[0] ?? "")) return TASK.test(args[0] ?? "");
	return args.some((w, i) => !w.startsWith("-") && !PICKS.test(args[i - 1] ?? "") && TASK.test(w));
}

// testRun answers the runner a command runs tests with, and its arguments.
function testRun(words) {
	if (goCommand(words, ["test"])) {
		const args = words.slice(words.indexOf("test", programAt(words)) + 1);
		// -c builds the test binary and runs no test.
		return args.some((w) => /^-c(=true)?$/.test(w)) ? undefined : { name: "go", args };
	}
	const { name, args } = launched(words);
	if (/^(jest|vitest|ava|mocha)$/.test(name) && !/^(install|add)$/.test(args[0] ?? "")) return { name, args };
	if (name === "playwright" && args[0] === "test") return { name, args };
	if ((name === "turbo" || name === "nx") && namesTest(name, args)) return { name, args };
}

// followed answers what a command hands on to: targets of the root's Makefile or Taskfile, a script of the root's
// package.json, or a shell script of the tree. undefined where there is nothing of these.
function followed(x, words) {
	const tool = program(words);
	if (tool === "make" || tool === "task") {
		const path = FILES[tool].find((p) => own(x.files, p));
		const names = words.slice(programAt(words) + 1).filter((w) => !w.startsWith("-") && !w.includes("="));
		if (!path || !names.length) return;
		const targets = names.map((name) => ({ name, target: (tool === "make" ? makeTarget : taskTarget)(x.files[path], name) }));
		if (targets.some(({ target }) => !target.there || target.unsure)) return;
		return targets.map(({ name, target }) => ({ from: path, key: `${tool} ${name}`, forgiven: target.forgiven, commands: [...target.needs.map((need) => ({ words: [tool, need] })), ...target.commands] }));
	}
	const script = scriptRun(words);
	if (script !== undefined && own(x.files, "package.json")) {
		let scripts;
		try {
			scripts = JSON.parse(x.files["package.json"]).scripts ?? {};
		} catch {
			throw new NotJudged("package.json is not JSON");
		}
		if (own(scripts, script)) return [{ from: "package.json", key: script, commands: segments(String(scripts[script]), 1) }];
	}
	const { file, shell } = started(words);
	if (own(x.files, file) && (shell || shellFirstLine(x.files[file]))) return [{ from: file, key: file, commands: commands(file, x.files[file]) }];
}

// The hooks that run at a commit and not at a push.
const AT_COMMIT = /^(pre-commit|prepare-commit-msg|commit-msg)$/;

// atPush answers a gate file's text without the hooks of a commit, the line numbers kept.
function atPush(path, text) {
	if (AT_COMMIT.test(basename(path))) return "";
	if (!/^\.?lefthook/i.test(basename(path))) return text;
	let commit = false;
	return text
		.split("\n")
		.map((line) => {
			const key = /^([^\s#][^:]*):/.exec(line);
			if (key) commit = AT_COMMIT.test(key[1]);
			return commit ? "" : line;
		})
		.join("\n");
}

// gateTests answers each test run the gate reaches, under the gate file's line, and whether something is run that is
// not read. A Taskfile is read where it is called, and not by itself.
function gateTests(x, cut) {
	const gates = x.scanned.filter((p) => gateFile(p) && !/^Taskfile/i.test(basename(p))).sort();
	if (!gates.length) throw new NotJudged("there is no gate file to read");
	const tests = [];
	const seen = new Set();
	let opaque = false;
	const walk = (list, from, at) => {
		for (const { words, line } of list) {
			if (printed(words)) continue;
			const where = at ?? { path: from, line };
			const test = testRun(words);
			if (test) {
				tests.push({ ...where, ...test, words, text: x.files[from] });
				continue;
			}
			const next = followed(x, words);
			if (!next) opaque ||= unfollowed(x.files, words) || /^(make|task|just)$/.test(program(words));
			for (const handed of next ?? []) {
				const key = `${where.path}:${where.line} ${handed.key}`;
				if (seen.has(key)) continue;
				seen.add(key);
				walk(handed.commands, handed.from, where);
			}
		}
	};
	for (const path of gates) {
		const text = cut(path, x.files[path]);
		if (SHARED.test(text)) opaque = true;
		walk(commands(path, text), path);
	}
	return { tests, opaque };
}

// judged reports each line once, and is not a pass where no run was seen or one was not read.
function judged(x, { tests, opaque }, fault) {
	const found = new Set();
	for (const test of tests) {
		const what = fault(test);
		const key = `${test.path}:${test.line}`;
		if (!what || found.has(key)) continue;
		found.add(key);
		x.at(test.path, test.line, what);
	}
	if (found.size) return;
	if (opaque) throw new NotJudged("the gate runs a program, a script, a target or a shared workflow this check does not follow");
	if (!tests.length) throw new NotJudged("no gate is seen to run tests");
}

const UPDATES_GO = /^--?update([-_]?goldens?)?(=(?!false$).*)?$/;
const UPDATES_JS = /^(-u|--update|--updateSnapshot|--update-snapshots)(=(?!(false|none)$).*)?$/;
const UPDATES_ENV = /^UPDATE_(GOLDENS?|SNAPSHOTS)=(?!(0|false)?$)/i;

// goldenWritten holds that no test a gate runs writes the file it should compare with.
function goldenWritten(x) {
	judged(x, gateTests(x, (path, text) => text), ({ name, args, words }) => {
		const flag = words.find((w) => UPDATES_ENV.test(w)) ?? args.find((w) => (name === "go" ? UPDATES_GO : UPDATES_JS).test(w) && !(name === "mocha" && /^-u(=|$)/.test(w)));
		if (flag) return `tests.generated.5: ${flag} makes the gate write the golden files it should compare with`;
	});
}

const SELECTS = /^(--changed|--onlyChanged|--only-changed|--findRelatedTests)(=.*)?$/;

// The flag and the variable that make turbo or nx run a task anew.
const UNCACHED = {
	turbo: { flag: /^--force(=true)?$/, variable: "TURBO_FORCE" },
	nx: { flag: /^--(skip-nx-cache|skipNxCache)(=true)?$/, variable: "NX_SKIP_NX_CACHE" },
};
const uncached = ({ flag, variable }, { args, words, text }) =>
	args.some((w) => flag.test(w)) ||
	words.some((w) => w === `${variable}=true`) ||
	new RegExp(`^\\s*(export\\s+)?${variable}\\s*(:|=)\\s*["']?true\\b`, "m").test(text);

// cachedTestRun holds that the tests a push runs are all run, and none is answered from a cache.
function cachedTestRun(x) {
	judged(x, gateTests(x, atPush), (test) => {
		const { name, args, words, text } = test;
		if (name === "go") {
			if (args.some((w) => /^-(test\.)?(fuzz|bench|list)\b/.test(w))) return;
			const counted = args.some((w, i) => /^--?count=[1-9]/.test(w) || /^--?count$/.test(w) && /^[1-9]/.test(args[i + 1] ?? ""));
			if (counted || words.some((w) => /^GOFLAGS=.*-count=[1-9]/.test(w)) || /GOFLAGS\s*[:?]?=?\s*["']?[^\n]*-count=[1-9]/.test(text)) return;
			return "tests.selection.1: go test without -count=1 may pass from the cache, for a run that did not happen";
		}
		if (args.some((w) => SELECTS.test(w)) || name === "jest" && args.includes("-o") || name === "nx" && args.includes("affected")) {
			return "tests.selection.1: the run takes only the tests of what changed";
		}
		if (own(UNCACHED, name) && !uncached(UNCACHED[name], test)) {
			return `tests.selection.1: ${name} may answer a test run from its cache`;
		}
	});
}

// The hooks of one stage: a hook file by its name, and in a lefthook file the block of that name.
function hookOf(stage, path, text) {
	if (basename(path) === stage) return text;
	if (!/^\.?lefthook/i.test(basename(path))) return "";
	let inside = false;
	return text
		.split("\n")
		.map((line) => {
			const key = /^([^\s#][^:]*):/.exec(line);
			if (key) inside = key[1] === stage;
			return inside ? line : "";
		})
		.join("\n");
}

const GITLEAKS = /(^|\/)gitleaks(\/v\d+)?(@\S+)?$/;
// scannerArgs answers what a command hands gitleaks, or nothing where it starts something else.
function scannerArgs(words) {
	const at = programAt(words);
	if (program(words) === "gitleaks") return words.slice(at + 1);
	if (program(words) === "go" && /^(run|tool)$/.test(words[at + 1]) && GITLEAKS.test(words[at + 2] ?? "")) return words.slice(at + 3);
}

// scans answers each gitleaks call the hooks of a stage reach, and whether they run something that is not read.
function scans(x, stage) {
	const calls = [];
	const seen = new Set();
	let opaque = false;
	let hook;
	const walk = (list, at) => {
		for (const command of list) {
			const { words, line, swallowed } = command;
			if (printed(words) || swallowed) continue;
			const where = at ?? { path: hook, line };
			const args = scannerArgs(words);
			if (args) {
				calls.push({ ...where, args });
				continue;
			}
			const next = followed(x, words);
			if (!next) opaque ||= unfollowed(x.files, words) || /^(make|task|just)$/.test(program(words));
			for (const handed of next ?? []) {
				if (seen.has(handed.key)) continue;
				seen.add(handed.key);
				walk(handed.commands, where);
			}
		}
	};
	let first;
	for (const path of x.scanned.filter((p) => gateFile(p) && !/^Taskfile|^\.github\//i.test(p)).sort()) {
		const text = hookOf(stage, path, x.files[path]);
		if (/^\s*(remotes|extends):/m.test(x.files[path]) || hookScripts(path, text)) opaque = true;
		if (!text.trim()) continue;
		first ??= path;
		hook = path;
		walk(commands(path, text));
	}
	return { calls, opaque, first };
}

// Whether --log-opts hands git anything but every commit. A word that narrows may stand after --all, and the
// words of a quoted value come apart, so it is looked for among all of them.
const NARROWS = /^(-\d+|-n\d*|--(since|until|after|before|max-count|not|first-parent|no-merges|merges|skip|author|committer|grep)(=.*)?|--|\^.*|.*[^./]\.\.\.?[^./].*)$/;
const partOfHistory = (args) =>
	args.some((w, i) => {
		if (!/^--log-opts(=|$)/.test(w)) return false;
		const value = w === "--log-opts" ? args[i + 1] : w.slice("--log-opts=".length);
		return value?.replace(/^["\x27]/, "") !== "--all" || args.some((other) => NARROWS.test(other));
	});

// Its name, wherever it stands: flags with their values may come before it.
const SUBCOMMAND = /^(git|protect|detect|dir|directory|file|stdin)$/;

const STAGES = {
	"pre-commit": { wanted: "the staged changes", holds: (sub, args) => (sub === "git" || sub === "protect") && args.includes("--staged") },
	"pre-push": {
		wanted: "the whole history",
		holds: (sub, args) => (sub === "git" || sub === "detect") && !args.some((w) => /^--(staged|pre-commit|no-git)(=|$)/.test(w)) && !partOfHistory(args),
	},
};

// secretsScanned holds that the commit hook scans what is staged and the push hook the whole history, both redacted.
function secretsScanned(x) {
	const hookFiles = x.scanned.filter((p) => gateFile(p) && !/^Taskfile|^\.github\//i.test(p)).sort();
	if (!hookFiles.length) throw new NotJudged("there is no hook to read");
	const missing = [];
	let opaque = false;
	for (const [stage, { wanted, holds }] of Object.entries(STAGES)) {
		const reached = scans(x, stage);
		const fitting = reached.calls.filter(({ args }) => holds(args.find((w) => SUBCOMMAND.test(w)), args));
		for (const { path, line, args } of fitting) {
			if (!args.some((w) => /^--redact(=100)?$/.test(w))) x.at(path, line, "supply.secrets.1: gitleaks without --redact reports the secret's value");
			if (args.some((w, i) => w === "--exit-code=0" || (w === "--exit-code" && args[i + 1] === "0"))) x.at(path, line, "supply.secrets.1: gitleaks told to exit 0 lets a found secret through");
		}
		if (fitting.length) continue;
		opaque ||= reached.opaque;
		missing.push({ path: reached.first ?? hookFiles[0], message: `supply.secrets.1: no ${stage} hook runs gitleaks over ${wanted}` });
	}
	if (missing.length && opaque) throw new NotJudged("a hook runs a program, a script, a target or a shared file this check does not follow");
	for (const { path, message } of missing) x.at(path, 1, message);
}
// What the entries in files of their own read gate files with.
const read = () => ({ NotJudged, SHARED, basename, commands, followed, gateFile, hookScripts, launched, passed, printed, program, programAt, shellFirstLine, shellcheckCall, started, testRun, uncommented, unfollowed });

// jobsOf answers a workflow's jobs: each with its lines, the jobs it needs, whether it calls a shared workflow and
// whether its condition lets it run after a needed job failed.
function jobsOf(text) {
	const all = text.split("\n").map(uncommented);
	const top = all.findIndex((l) => /^jobs:\s*$/.test(l));
	const jobs = new Map();
	if (top < 0) return jobs;
	let column;
	let job;
	let inner;
	let listing = false;
	for (let i = top + 1; i < all.length; i++) {
		const line = all[i];
		if (!line.trim()) continue;
		const at = indent(line);
		if (at === 0) break;
		column ??= at;
		if (at === column) {
			const name = /^\s*["']?([\w-]+)["']?:/.exec(line)?.[1];
			if (!name) return new Map();
			jobs.set(name, (job = { from: i + 1, to: i + 1, needs: [], shared: false, regardless: false, torn: false }));
			inner = undefined;
			listing = false;
			continue;
		}
		job.to = i + 1;
		inner ??= at;
		if (listing && /^\s*-\s/.test(line)) {
			job.needs.push(unquoted(line.trim().slice(1)));
			continue;
		}
		listing = false;
		if (at !== inner) continue;
		const [, key, value = ""] = /^\s*([\w-]+):\s*(.*?)\s*$/.exec(line) ?? [];
		if (key === "uses") job.shared = true;
		if (key === "if" && /\b(always|failure|cancelled)\s*\(/.test(value)) job.regardless = true;
		if (key !== "needs") continue;
		if (value.startsWith("[") && !value.endsWith("]")) job.torn = true;
		else if (value) job.needs.push(...value.replace(/^\[|\]$/g, "").split(",").map(unquoted).filter(Boolean));
		else listing = true;
	}
	return jobs;
}

// tagStarted answers whether a release, a pushed tag or a created ref starts the workflow.
function tagStarted(text) {
	const all = text.split("\n").map(uncommented);
	const top = all.findIndex((l) => /^["']?on["']?:/.test(l));
	if (top < 0) return false;
	const inline = all[top].replace(/^[^:]*:/, "");
	if (/\brelease\b|\bcreate\b|\btags(-ignore)?\b/.test(inline)) return true;
	let column;
	let event;
	for (const line of all.slice(top + 1)) {
		if (!line.trim()) continue;
		const at = indent(line);
		if (at === 0 && !line.startsWith("-")) break;
		column ??= at;
		if (at === column) {
			event = /^\s*(?:-\s+)?["']?([\w-]+)/.exec(line)?.[1];
			if (event === "release" || event === "create" || (event === "push" && /\btags(-ignore)?\b/.test(line))) return true;
		} else if (event === "push" && /^\s*tags(-ignore)?:/.test(line)) return true;
	}
	return false;
}

// pushes answers what a command does with a tag: true where it pushes one, undefined where that cannot be told.
function pushes({ words, substituted }) {
	if (printed(words)) return false;
	const rest = words.slice(programAt(words) + 1);
	if (program(words) === "gh") {
		// A draft makes no tag yet; publishing it does.
		if (rest[0] !== "release") return false;
		if (rest[1] === "edit") return rest.includes("--draft=false");
		return rest[1] === "create" && !rest.some((a) => a === "--draft" || a === "-d" || a === "--draft=true");
	}
	const at = rest.indexOf("push");
	if (program(words) !== "git" || at < 0) return false;
	const args = rest.slice(at + 1);
	if (args.some((a) => /^--(tags|follow-tags|mirror)$/.test(a) || a === "tag" || a.includes("refs/tags/") || /^\+?(v\d+$|v?\d+\.\d+)/.test(a))) return true;
	return substituted || args.some((a) => a.includes("$") || a.includes("{{")) ? undefined : false;
}

// releaseCompare holds that no named release workflow pushes a tag before the project's API compare ran: earlier in
// the same job, or in a job it needs. The workflows and the compare's command are the project's to name.
function releaseCompare(x) {
	const patterns = [x.places?.["release-workflows"] ?? []].flat();
	// A place takes no space in a word, so a command may be written with colons between its words.
	const compares = [x.places?.["api-compare"] ?? []].flat().flatMap((c) => {
		const words = String(c).trim().split(/\s+/);
		return words.length === 1 && words[0].includes(":") ? [words, words[0].split(":")] : [words];
	});
	if (!patterns.length) throw new NotJudged("the place release-workflows is not filled");
	if (!compares.length || compares.some((c) => !c[0])) throw new NotJudged("the place api-compare is not filled: name the command that compares the API");
	const compared = ({ words }) => !printed(words) && compares.some((c) => c.every((w, i) => (i ? words[programAt(words) + i] === w : program(words) === basename(w))));
	let read = 0;
	let late = false;
	for (const pattern of patterns) {
		const match = deepGlob(pattern);
		const files = x.scanned.filter((p) => match.test(p)).sort();
		if (!files.length) x.skip(`place release-workflows names ${pattern}, which is not tracked`);
		for (const path of files) {
			const text = x.files[path];
			const jobs = jobsOf(text);
			if (!jobs.size) {
				x.skip(`${path}: its jobs cannot be read`);
				continue;
			}
			const all = commands(path, text);
			const started = tagStarted(text);
			const inside = (job, c) => c.line >= job.from && c.line <= job.to;
			const needed = (job, seen = new Set()) => {
				for (const name of job.needs) {
					const next = jobs.get(name);
					if (next && !seen.has(next)) needed(next, seen.add(next));
				}
				return [...seen];
			};
			const lines = text.split("\n").map(uncommented);
			const named = (line) => {
				const action = /^\s*(?:-\s+)?uses:\s*(\S+)/.exec(line)?.[1];
				return Boolean(action) && compares.some((c) => action.includes(basename(c[0])));
			};
			const behind = ({ words }) =>
				!printed(words) &&
				(unfollowed(x.files, words) || /^(make|task)$/.test(program(words)) || (/^(bash|sh|node)$/.test(program(words)) && words.some((w) => /\.(sh|bash|mjs|js)$/.test(w))));
			const hidden = (job, i, earlier) =>
				all.some((c, n) => behind(c) && ((n < i && inside(job, c)) || earlier.some((j) => inside(j, c)))) ||
				[job, ...earlier].some((j) => lines.slice(j.from - 1, j === job ? all[i].line : j.to).some(named));
			for (const job of jobs.values()) {
				for (const [i, command] of all.entries()) {
					if (!inside(job, command)) continue;
					const tag = pushes(command);
					if (tag === false) continue;
					// The release's own tag is out already, so a compare here comes late, whatever is pushed.
					if (started) {
						late = true;
						continue;
					}
					const at = `${path}:${command.line}`;
					if (tag === undefined) {
						x.skip(`${at}: whether this push carries a tag cannot be told from a variable: push the tag as refs/tags/<name>`);
						continue;
					}
					read++;
					const before = all.filter((c, n) => n < i && inside(job, c) && compared(c));
					const earlier = job.regardless ? [] : needed(job);
					const found = [...before, ...all.filter((c) => compared(c) && earlier.some((j) => inside(j, c)))];
					if (found.some((c) => !c.swallowed)) continue;
					if (found.length) x.skip(`${at}: the compare before this push can fail and stop nothing, or its file forgives a failure`);
					else if ([job, ...needed(job)].some((j) => j.torn)) x.skip(`${at}: a needs list over several lines is not read: write it on one line`);
					else if ([job, ...needed(job)].some((j) => j.shared)) x.skip(`${at}: a job before this push calls a shared workflow, which is not followed`);
					else if (hidden(job, i, earlier)) x.skip(`${at}: an earlier step calls a make target, a task, a script or an action that may hold the compare: name it in api-compare`);
					else x.at(path, command.line, `${path}: the tag is pushed before the API is compared`);
				}
			}
		}
	}
	if (!read) x.skip(late ? "the tag starts this workflow, so its compare comes after the tag: name the workflow that pushes the tag" : "no tag push was read in the release workflows");
}

export const ENTRIES = {
	"supply-release-2": releaseCompare,
	"secrets-scanned": secretsScanned,
	"softened-gate": softenedGate,
	"shell-linted": shellLinted,
	"line-ends": lineEnds,
	"module-sums": moduleSums,
	"vet-32-bit": vet32,
	"go-race-release": raceRelease,
	"golden-written": goldenWritten,
	"cached-test-run": cachedTestRun,
	"own-scripts-gated": (x) => ownScriptsGated(x, read()),
	"runner-flags-once": (x) => runnerFlagsOnce(x, read()),
};

/** input: {entries: [{entry, places?}], files: {path: text}}. */
export function check(input) {
	input = openInput(input);
	const findings = [];
	const notJudged = [];
	for (const { entry, places } of input.entries) {
		if (!own(ENTRIES, entry)) {
			notJudged.push({ entry, reason: "no such entry" });
			continue;
		}
		const found = [];
		try {
			if (!Object.keys(input.files).length) throw new NotJudged("there is no file to judge");
			ENTRIES[entry]({ places, files: input.files, digest: input.digest, scanned: scanned(input), skip: (reason) => notJudged.push({ entry, reason }), at: (path, line, message) => found.push({ entry, path, line, message }) });
			findings.push(...found);
		} catch (e) {
			notJudged.push({ entry, reason: e instanceof NotJudged ? e.message : `its files are not in the form it reads (${e.message})` });
		}
	}
	return { findings, notJudged };
}
