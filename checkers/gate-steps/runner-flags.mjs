// tests.runners.3: the test runner's race and shuffle flags are written in one of the project's gate files. h holds
// what check.mjs reads them with.
const MAKEFILE = /^(Makefile|GNUmakefile|makefile|[^/]*\.mk|justfile|Justfile)$/;
const GO_RACE = /^--?race(=(true|1))?$/;
const GO_SHUFFLE = /^--?shuffle(=(?!off$).+)?$/;
const JS_SHUFFLE = /^--(sequence\.shuffle(\.\w+)?|randomize|shuffle)(=(?!false$).*)?$/;
const GOFLAGS = {
	race: /\bGOFLAGS\s*(:|\?=|:=|=)\s*["']?[^\n]*-race\b/,
	shuffle: /\bGOFLAGS\s*(:|\?=|:=|=)\s*["']?[^\n]*-shuffle=(?!off\b)/,
};

// The flags a test run is given.
function flags(name, args) {
	const out = [];
	const goes = name === "go" || name === "gotestsum";
	if (goes && args.some((w) => GO_RACE.test(w))) out.push("race");
	if (goes ? args.some((w, i) => GO_SHUFFLE.test(w) && !(/^--?shuffle$/.test(w) && args[i + 1] === "off")) : args.some((w) => JS_SHUFFLE.test(w))) out.push("shuffle");
	return out;
}

export function runnerFlagsOnce(x, h) {
	const files = x.scanned.filter((p) => !h.passed(p) && (h.gateFile(p) || MAKEFILE.test(h.basename(p)) || h.basename(p) === "package.json")).sort();
	const written = { race: new Map(), shuffle: new Map() };
	const add = (flag, path, line) => written[flag].has(path) || written[flag].set(path, line);
	let tests = false;
	let unread;
	for (const path of files) {
		const make = MAKEFILE.test(h.basename(path));
		const text = make ? x.files[path].replace(/^\t[-@+]+/gm, "\t") : x.files[path];
		if (h.SHARED.test(text)) unread = "a shared workflow";
		text.split("\n").forEach((line, at) => {
			for (const flag of ["race", "shuffle"]) if (GOFLAGS[flag].test(h.uncommented(line))) add(flag, path, at + 1);
		});
		for (const { words, line } of h.commands(path, text)) {
			if (h.printed(words)) continue;
			const run = h.program(words) === "gotestsum" ? { name: "gotestsum", args: words.slice(h.programAt(words) + 1) } : h.testRun(words);
			if (!run) continue;
			tests = true;
			if (run.args.some((w) => w.startsWith("$") || w.includes("{{"))) unread = "a flag that is a variable";
			for (const flag of flags(run.name, run.args)) add(flag, path, line);
		}
	}
	let found = false;
	for (const [flag, at] of Object.entries(written)) {
		const [first, ...more] = at.keys();
		for (const path of more) {
			found = true;
			x.at(path, at.get(path), `tests.runners.3: the ${flag} flag is written here and in ${first}: write it in one place`);
		}
	}
	if (found) return;
	if (unread) throw new h.NotJudged(`a gate file runs ${unread}, which this check does not read`);
	if (!tests) throw new h.NotJudged("no gate file is seen to run tests");
}
