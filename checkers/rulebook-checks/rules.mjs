// What the config and the waivers file say of a finding: which rules an entry stands for, how much it weighs, in
// which files it holds, and which findings the project has waived. It reads no disk and imports nothing.
//
// gragas answers the same questions in Go: pathglob.Match, project.WaiverMisses and Applied.File. The rows of
// their tests stand in test/rules.test.mjs, and a row that changes there changes here.

// The run can't be made: nothing it would say could be trusted.
export class Stop extends Error {}

export const LEVELS = ["error", "warning", "info"];
// The members of a config entry that are the runner's. No check is given one, so no check has an option by the name.
export const OURS = ["rules", "level", "files", "exempt"];
const STATES = ["active", "expired", "orphaned", "closed"];
const FORMAT = 1;

const isObject = (v) => typeof v === "object" && v !== null && !Array.isArray(v);
const isWord = (v) => typeof v === "string" && v !== "";

// ---- paths

// A path that stays inside its folder, in the one spelling git uses.
export function inside(path) {
	if (typeof path !== "string" || path === "" || /[\\:\p{Cc}]/u.test(path)) return false;
	return path.split("/").every((part) => part !== "" && part !== "." && part !== ".." && part.toLowerCase() !== ".git");
}

// Whether a text is a glob: names with * and ? in them, or ** alone, between slashes.
export const isGlob = (text) => isWord(text) && !/[[\]{}\\]/.test(text) && text.split("/").every((part) => part !== "" && (part === "**" || !part.includes("**")));

// Whether the steps of pattern take in all of items, one each, where a star takes any number of them, none too.
// Only the last star is ever tried again, so no pattern takes longer than its length times that of items.
function takes(pattern, items, star, fits) {
	let p = 0;
	let i = 0;
	let last = -1;
	let from = 0;
	while (i < items.length) {
		if (p < pattern.length && pattern[p] === star) {
			last = p++;
			from = i;
		} else if (p < pattern.length && fits(pattern[p], items[i])) {
			p++;
			i++;
		} else if (last >= 0) {
			p = last + 1;
			i = ++from;
		} else return false;
	}
	while (pattern[p] === star) p++;
	return p === pattern.length;
}

const oneCharacter = (want, got) => want === "?" || want === got;
const oneName = (want, got) => takes([...want], [...got], "*", oneCharacter);

// Whether a glob matches a path, case exact. The empty path is the root, which ** alone matches. A glob that ends in
// /** holds the folder it opens as well. A text outside the grammar matches nothing.
export const matches = (glob, path) => isGlob(glob) && takes(glob.split("/"), path === "" ? [] : path.split("/"), "**", oneName);

// Whether one of globs matches the file or the folder that holds it.
export function reaches(globs, file) {
	const folder = file.slice(0, Math.max(file.lastIndexOf("/"), 0));
	return globs.some((glob) => matches(glob, file) || matches(glob, folder));
}

// ---- the waivers

// Whether a waiver's path takes in the whole project.
export function wholeProject(path) {
	if (path === ".") return true;
	const parts = path.split("/");
	const others = parts.filter((part) => part !== "**");
	// ?* and *? hold every name of a step, as * does.
	const every = (part) => part.includes("*") && !part.includes("**") && ["", "?"].includes(part.replaceAll("*", ""));
	return others.length <= 1 && others.every(every) && others.length < parts.length;
}

// Whether a waiver's path holds a file: the file itself, a folder above it, or a pattern that matches it. A path
// outside the grammar is a name and no pattern.
function holdsFile(path, file) {
	if (wholeProject(path)) return true;
	if (path === "" || file === "") return false;
	return file === path || file.startsWith(`${path}/`) || matches(path, file);
}

// A real day, written YYYY-MM-DD.
export function isDay(text) {
	if (typeof text !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(text)) return false;
	const day = new Date(`${text}T00:00:00Z`);
	return !Number.isNaN(day.getTime()) && day.toISOString().slice(0, 10) === text;
}

// Why a waiver does not clear a finding of rule in file on the day today, or "" where it does.
export function misses(waiver, rule, file, today) {
	if (waiver.state === "expired" || (waiver.state === "active" && waiver.expiry < today)) return "expired";
	if (waiver.state !== "active") return "not open";
	if (!isDay(today)) return "no day";
	if (waiver.rule !== rule) return "another rule";
	return holdsFile(waiver.path, file) ? "" : "another path";
}

// The waivers a text holds, one to a line. Every line has to be one: a file that is read in part would clear or keep
// a finding by chance. The members no question here is asked of are left to gragas check.
const ONE_FORM = "write it as one JSON object with no space outside its strings, each member once, no escape JSON can do without, and an LF at its end";

export function waiversOf(text, said) {
	const lines = text.split("\n");
	if (lines.at(-1) === "") lines.pop();
	const ids = new Set();
	return lines.map((line, i) => {
		const refuse = (why, next = "gragas check says how to mend it") => new Stop(`${said}:${i + 1}: ${why}: ${next}`);
		let one;
		try {
			one = JSON.parse(line);
		} catch {
			throw refuse("the line is not JSON");
		}
		if (!isObject(one)) throw refuse("the line is not a JSON object");
		// A name written twice, which two readers can take in two ways, does not come back the same. Nor does a line
		// with a space or a CR, which gragas check takes, so the way to mend it is said here.
		if (JSON.stringify(one) !== line) throw refuse("the line is not in the one form this program reads", ONE_FORM);
		if (one.format !== FORMAT) throw refuse(`its format is not ${FORMAT}, the one this program reads`);
		for (const name of ["id", "rule", "path"]) if (!isWord(one[name])) throw refuse(`the waiver has no ${name}`);
		if (!STATES.includes(one.state)) throw refuse(`its state is not one of ${STATES.join(", ")}`);
		if (!isDay(one.expiry)) throw refuse("its expiry is not a day, written YYYY-MM-DD");
		if (ids.has(one.id)) throw refuse(`the id ${one.id} is written twice`);
		ids.add(one.id);
		const { id, rule, path, state, expiry } = one;
		return { id, rule, path, state, expiry };
	});
}

// ---- an entry's terms, and what they make of a finding

// Splits what the config holds for an entry into the runner's four members and the check's options. All four have to
// be there: one left out would be read as the mildest or the strictest, and nobody would have said which.
export function termsOf(id, held) {
	const { rules, level, files, exempt, ...options } = held;
	const refuse = (why) => new Stop(`the config: ${id} ${why}`);
	if (!Array.isArray(rules) || rules.length === 0 || !rules.every(isWord) || new Set(rules).size !== rules.length) throw refuse("has no rules: a list of the ids it stands for, each once");
	if (!LEVELS.includes(level)) throw refuse(`has no level: ${LEVELS.join(", ")}`);
	for (const [name, globs] of Object.entries({ files, exempt })) {
		if (!Array.isArray(globs)) throw refuse(`has no ${name}: a list of globs, which may be empty`);
		// Such a glob matches nothing, so in files it would drop every finding and say nothing.
		const wrong = globs.find((glob) => !isGlob(glob) || glob.split("/").some((part) => part === "." || part === ".."));
		if (wrong !== undefined) throw refuse(`holds ${JSON.stringify(wrong)} in ${name}, which is no glob of names, *, ? and **`);
	}
	return { terms: { rules, level, files, exempt }, options };
}

// What becomes of a finding at path, by the entry's terms and the project's waivers on the day today:
//   finding   it is red
//   listed    it is printed, and the entry's level keeps it from being red
//   outside   the entry does not hold in that file
//   waived    by holds a waiver for each rule of the entry
// late holds the waivers that would have cleared it, had they not expired.
export function weighed(path, { rules, level, files, exempt }, waivers, today) {
	// Before all else: a path that leaves the project lies outside every glob and under every waiver of the whole.
	if (!inside(path)) return { as: "finding", late: [] };
	if ((files.length > 0 && !reaches(files, path)) || reaches(exempt, path)) return { as: "outside" };
	const by = rules.map((rule) => waivers.find((w) => misses(w, rule, path, today) === ""));
	if (by.every((w) => w !== undefined)) return { as: "waived", by };
	const late = waivers.filter((w) => misses(w, w.rule, path, today) === "expired" && rules.includes(w.rule) && holdsFile(w.path, path));
	return { as: level === "error" ? "finding" : "listed", late };
}
