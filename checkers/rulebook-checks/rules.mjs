// What the config and the pin say of a finding: which rules an entry stands for, how much it weighs, in which files
// it holds, and which findings the project skips. It reads no disk and imports nothing.
//
// gragas answers the same questions in Go: pathglob.Match, project.ParsePin, SkipMisses, SkippedAt and Applied.File.
// The rows of their tests stand in test/rules.test.mjs, and a row that changes there changes here.

// The run can't be made: nothing it would say could be trusted.
export class Stop extends Error {}

export const LEVELS = ["error", "warning", "info"];
// The members of a config entry that are the runner's. No check is given one, so no check has an option by the name.
export const OURS = ["rules", "level", "files", "exempt"];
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

// A real day, written YYYY-MM-DD.
export function isDay(text) {
	if (typeof text !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(text)) return false;
	const day = new Date(`${text}T00:00:00Z`);
	return !Number.isNaN(day.getTime()) && day.toISOString().slice(0, 10) === text;
}

// ---- the pin

const PIN_BYTES = 1024 * 1024;
// As deep as gragas's own reader goes.
const DEEPEST = 10000;
const MOST_PUBLISHERS = 64;
// A publisher's name, as gragas's model.PublisherName takes it.
const PUBLISHER = /^(?=.{1,64}$)@?[a-z0-9_][a-z0-9._-]*$/;
// The spaces and control characters are Go's: strings.TrimSpace and unicode.IsControl. trim() takes U+FEFF as well.
const BLANK = /^\p{White_Space}*$/u;
const EDGE = /^\p{White_Space}|\p{White_Space}$/u;
const CONTROL = /\p{Cc}/u;
const TOKENS = /"[^"\\]*(?:\\.[^"\\]*)*"|[{}[\],:]/g;

// Why a text that JSON.parse took still can be read in two ways, or "". JSON.parse keeps the last of two members of one
// name and says nothing. The names are compared after their escapes are read.
function twoWays(text) {
	const open = [];
	let last;
	for (const [token] of text.matchAll(TOKENS)) {
		if (token === "{" || token === "[") {
			if (open.push(token === "{" ? new Set() : undefined) > DEEPEST) return "is nested too deep";
		} else if (token === "}" || token === "]") open.pop();
		else if (token === ":") {
			const names = open.at(-1);
			if (names.has(last)) return `names the member ${JSON.stringify(last)} twice`;
			names.add(last);
		} else if (token !== ",") {
			last = JSON.parse(token);
			if (!last.isWellFormed()) return "holds half of a character";
		}
	}
	return "";
}

// Holds the names of an object's members to those it has to have and those it may have.
function members(object, must, may, refuse) {
	const names = Object.keys(object);
	const other = names.find((name) => !must.includes(name) && !may.includes(name));
	if (other !== undefined) throw refuse(`holds ${JSON.stringify(other)}, which is no member of it`);
	const missing = must.find((name) => !names.includes(name));
	if (missing !== undefined) throw refuse(`has no ${missing}`);
}

function publishersOf(entry, refuse) {
	if (!Object.hasOwn(entry, "publishers")) return [];
	const { publishers, version } = entry;
	if (!isWord(version)) throw refuse("has publishers and no version");
	if (!Array.isArray(publishers) || publishers.length === 0 || publishers.length > MOST_PUBLISHERS) throw refuse(`has publishers that are no list of 1 to ${MOST_PUBLISHERS} names`);
	if (!publishers.every((name) => typeof name === "string" && PUBLISHER.test(name))) throw refuse("has publishers with one that is no publisher's name");
	// Such names are ASCII, so < is the order of their bytes.
	if (publishers.some((name, i) => i > 0 && publishers[i - 1] >= name)) throw refuse("has publishers that are not each written once, in byte order");
	return publishers;
}

// Whether folder can stand in a skip's in: a file or folder of the project, and no pattern.
const isPlace = (folder) =>
	typeof folder === "string" && !/[:*?\\]/.test(folder) && !EDGE.test(folder) && !CONTROL.test(folder) && folder.split("/").every((part) => part !== "" && part !== "." && part !== "..");

const DAYS = ["until", "review_by"];
// The id of the judged commit that every example pair is given: a pair can't name a commit that is made while it
// runs. Whatever runs the pairs takes it from here.
export const PAIR_COMMIT = "0123456789abcdef0123456789abcdef01234567";

// What a line of skip leaves out, by the one of these members it holds.
const OF = ["rule", "subject", "tag"];
const TEXTS = [...OF, "reason", "owner", "approved_by", ...DAYS];
// The members a pin may hold beside the three it needs, as gragas takes them. The runner reads skip; the others bear on
// none of its questions and are left to gragas check.
const PIN_MAY = ["skip", "level", "change", "same", "prefer", "require", "not_our_renderings", "own", "name", "private"];
// dimension:name, neither half blank, and no space about the dimension.
const isTag = (tag) => {
	const [dimension, ...name] = tag.split(":");
	return !BLANK.test(dimension) && !EDGE.test(dimension) && !BLANK.test(name.join(":"));
};

// One line of skip, by its place in the list, which is the only name it has.
function skipOf(held, n, said) {
	const refuse = (why) => new Stop(`skip ${n} of ${said} ${why}: gragas check says how to mend it`);
	if (!isObject(held)) throw refuse("is not an object that holds rule or tag");
	members(held, [], ["in", ...TEXTS], refuse);
	if (OF.filter((name) => Object.hasOwn(held, name)).length !== 1) throw refuse("needs a rule, a subject or a tag, and holds one of them only");
	for (const name of TEXTS.filter((one) => Object.hasOwn(held, one))) {
		const text = held[name];
		if (typeof text !== "string" || BLANK.test(text) || CONTROL.test(text)) throw refuse(`has a ${name} that is not one line of text`);
		if (DAYS.includes(name) && !isDay(text)) throw refuse(`has a ${name} that is not a day, written YYYY-MM-DD`);
	}
	const { rule, tag, until, in: places } = held;
	if (tag !== undefined && !isTag(tag)) throw refuse("has a tag that is not dimension:name");
	if (until === undefined && held.reason === undefined) throw refuse("has no until, and so needs a reason");
	if (until !== undefined && (held.reason === undefined || held.owner === undefined)) throw refuse("has until, and so needs a reason and an owner");
	if (places !== undefined) {
		if (!Array.isArray(places) || places.length === 0 || !places.every(isPlace)) throw refuse("has an in that is not a list of files or folders of the project, with no pattern");
		if (new Set(places).size !== places.length) throw refuse("names a folder twice in its in");
	}
	return { n, rule, in: places, until };
}

// The entries of rulebooks, each held to its form, and the publishers of the first. The publishers of a later entry are
// read and not taken: left out, a check is refused, and never run on a yes that was another rulebook's.
function publishersIn(rulebooks, refuse) {
	const ofEntry = (reason) => refuse(`has an entry of rulebooks that ${reason}`);
	const names = new Set();
	const all = rulebooks.map((entry, i) => {
		members(entry, ["name", "source"], ["version", "places", "publishers", "take"], ofEntry);
		if (names.has(entry.name)) throw ofEntry("names a rulebook a second time");
		names.add(entry.name);
		if (i > 0 && Object.hasOwn(entry, "places")) throw ofEntry("has places, which stand in the first entry only");
		if (rulebooks.length > 1 && !isWord(entry.version)) throw ofEntry("has no version, and is one of several");
		return publishersOf(entry, ofEntry);
	});
	return all[0];
}

// The publishers of checks and the skips the pin's text holds. The pin is read whole or not at all: read in part, it
// would clear or keep a finding by chance. What no question here is asked of is left to gragas check.
export function pinOf(text, said) {
	const refuse = (why) => new Stop(`${said} ${why}: gragas check says how to mend it`);
	if (new TextEncoder().encode(text).length > PIN_BYTES) throw refuse(`is longer than ${PIN_BYTES} bytes`);
	if (text.includes("\r\n")) throw refuse("has line ends of two characters");
	let pin;
	try {
		// A byte order mark is no JSON, and is refused here.
		pin = JSON.parse(text);
	} catch {
		throw refuse("is not JSON");
	}
	if (!isObject(pin)) throw refuse("is not a JSON object");
	const why = twoWays(text);
	if (why !== "") throw refuse(why);
	if (pin.format !== FORMAT) throw refuse(`has a format that is not ${FORMAT}, the one this program reads`);
	members(pin, ["format", "rulebooks", "tags"], PIN_MAY, refuse);
	const { rulebooks, skip = [] } = pin;
	if (!Array.isArray(rulebooks) || rulebooks.length === 0 || !rulebooks.every(isObject)) throw refuse("has rulebooks that are not a list of objects, at least one");
	const publishers = publishersIn(rulebooks, refuse);
	if (!Array.isArray(skip)) throw refuse("has a skip that is not a list");
	return { publishers, skips: skip.map((held, i) => skipOf(held, i + 1, said)) };
}

// Why checks may have run beside the pin with this text, null for one that is no text, or "" where none could: this
// program runs a check only where the pin names its publisher, and here the word publishers is no member of anything.
// The rest of the pin may have any form.
export function mayHaveRun(text) {
	const unread = "can't be read";
	if (text === null || text.length > PIN_BYTES) return unread;
	let named = false;
	try {
		const pin = JSON.parse(text, (name, value) => {
			named ||= name === "publishers";
			return value;
		});
		if (!isObject(pin) || twoWays(text) !== "") return unread;
	} catch {
		return unread;
	}
	return named ? "names a publisher of checks" : "";
}

// ---- places, made files, the base ref and what a check answers

const MOST_PLACES = 64;
const MOST_ITEMS = 128;
const isText = (v) => typeof v === "string" && v !== "";
const isTexts = (v) => Array.isArray(v) && v.length > 0 && v.length <= MOST_ITEMS && v.every(isText);

// What is wrong with the places of one entry, "" for nothing: by name a text, a list of texts, or such a list for each
// group.
export function placesFault(places) {
	if (!isObject(places)) return "has places that are no object";
	const names = Object.keys(places);
	if (names.length > MOST_PLACES) return `has more than ${MOST_PLACES} places`;
	const groups = (v) => isObject(v) && Object.keys(v).length > 0 && Object.keys(v).length <= MOST_ITEMS && Object.values(v).every(isTexts);
	const wrong = names.find((name) => !(isText(places[name]) || isTexts(places[name]) || groups(places[name])));
	return wrong === undefined ? "" : `has a place ${wrong} that is no text, no list of texts and no lists by group`;
}

// What is wrong with the made files one entry names, "" for nothing: by name one path inside the project, which
// ends in / where it is a folder's.
export function madeFault(made) {
	if (!isObject(made)) return "has made files that are no object";
	const names = Object.keys(made);
	if (names.length > MOST_PLACES) return `has more than ${MOST_PLACES} made files`;
	const wrong = names.find((name) => !(isText(made[name]) && inside(made[name].replace(/\/$/, ""))));
	return wrong === undefined ? "" : `has a made file ${wrong} that is no path inside the project`;
}

// What is wrong with the name of a revision, "" for nothing: what git could read as an option, a range or more than one
// is none. These are the names gragas check takes for the same setting.
export function refFault(ref) {
	const plain = ref !== "" && ref.length <= 255 && /^[!-~]+$/.test(ref) && !/[\\~^:?*[]/.test(ref);
	const one = !/^[-/.]/.test(ref) && !/\.\.|@\{|\/\/|\/\./.test(ref) && !/(?:[/.]|\.lock)$/.test(ref);
	return plain && one ? "" : "is not the name of one revision, such as origin/main";
}

// Whether a check's answer has the form every check gives, for the one part it was asked. It may leave out notes.
export function wellFormed(answer, part) {
	if (!isObject(answer) || !Array.isArray(answer.findings) || !Array.isArray(answer.notJudged)) return false;
	const { findings, notJudged, notes = [] } = answer;
	const ours = (one) => isObject(one) && one.entry === part;
	return (
		findings.every((f) => ours(f) && isText(f.path) && Number.isInteger(f.line) && f.line >= 0 && isText(f.message)) &&
		notJudged.every((n) => ours(n) && isText(n.reason)) &&
		Array.isArray(notes) &&
		notes.every((n) => ours(n) && isText(n.message))
	);
}

// ---- the skips

// Why a skip does not clear a finding of rule in file on the day today, or "" where it does. A place in in is the file
// itself or a folder above it. Without in it holds in the whole project, and without until it needs no day.
export function misses(skip, rule, file, today) {
	if (skip.until !== undefined && !isDay(today)) return "no day";
	if (skip.until !== undefined && skip.until < today) return "ended";
	if (skip.rule !== rule) return "another rule";
	return skip.in === undefined || skip.in.some((place) => file === place || file.startsWith(`${place}/`)) ? "" : "another path";
}

// The parts of the checks in two columns, as globs over <check>/<part>. A finding of a strict part is about a file that
// runs or skips a check, so only a skip with until that names that very file excuses it. Each part a rule binds stands
// in one column, which test/rules.test.mjs holds. A part in neither is strict. A part that comes into the ordinary
// column, or moves there, is read by a security reader first, so each is written out.
export const STRICT = ["baselines/*", "gate-records/*", "gate-steps/*", "lint-reports/*", "project-config/gates-command-15-*",
	// Written out until a security reader takes one into the ordinary column.
	"built-web/web-delivery-7-empty",
	"built-web/web-delivery-7-server",
	"built-web/web-speed-1",
	"built-web/web-speed-2",
	"built-web/web-speed-7",
	"change-records/arch-decisions-5",
	"change-records/arch-structure-8",
	"change-records/daemon-resilience-7",
	"change-records/docs-samples-3",
	"change-records/supply-bumps-1",
	"change-records/supply-intake-3",
	"change-records/supply-intake-8",
	"change-records/web-delivery-5",
	"command-tree/cli-commands-11-1",
	"command-tree/cli-commands-11-2",
	"command-tree/cli-commands-11-3",
	"command-tree/cli-commands-17",
	"command-tree/cli-commands-19-1",
	"command-tree/cli-commands-19-2",
	"command-tree/cli-commands-19-3",
	"command-tree/cli-commands-19-4",
	"command-tree/cli-commands-20-1",
	"command-tree/cli-commands-20-2",
	"command-tree/cli-commands-26-1",
	"command-tree/cli-commands-26-2",
	"command-tree/cli-commands-27-2",
	"command-tree/cli-environment-13",
	"command-tree/cli-look-8",
	"command-tree/cli-output-11",
	"command-tree/cli-output-3-1",
	"command-tree/cli-output-3-2",
	"command-tree/cli-output-4-1",
	"command-tree/cli-output-4-2",
	"command-tree/docs-glossary-3",
	"command-tree/tests-journeys-1-1",
	"command-tree/tests-journeys-1-2",
	"command-tree/tests-journeys-4",
	"contracts/contract-break",
	"contracts/event-break",
	"contracts/event-envelope",
	"contracts/event-one-definition",
	"contracts/example-pins",
	"contracts/place-words",
	"contracts/route-callers",
	"contracts/supply-bumps-4",
	"contracts/unit-names",
	"copied-files/arch-shared-5-1",
	"copied-files/arch-shared-5-2",
	"copied-files/arch-shared-5-3",
	"copied-files/arch-shared-6",
	"copied-files/arch-templates-1",
	"copied-files/arch-templates-3",
	"copied-files/arch-templates-4",
	"copied-files/code-duplication-2-1",
	"copied-files/code-duplication-2-2",
	"copied-files/docs-freshness-7-1",
	"copied-files/docs-freshness-7-2",
	"copied-files/gates-registry-12",
	"copied-files/postgres-schema-4",
	"copied-files/react-routing-1-1",
	"copied-files/react-routing-1-2",
	"copied-files/supply-provenance-3",
	"copied-files/supply-provenance-4",
	"copied-files/supply-provenance-5",
	"copied-files/ts-schema-1-1",
	"copied-files/ts-schema-1-2",
	"copied-files/web-states-8-1",
	"copied-files/web-states-8-2",
	"copied-files/web-tokens-10-1",
	"copied-files/web-tokens-10-2",
	"copied-files/web-tokens-2",
	"design-values/web-accessibility-15",
	"design-values/web-tokens-18",
	"design-values/web-tokens-8",
	"design-values/web-tokens-9",
	"docs/agents-tickets-8-no-link",
	"docs/agents-tickets-8-no-row",
	"docs/agents-tickets-8-twice",
	"docs/docs-freshness-1-header",
	"docs/docs-freshness-1-index",
	"docs/docs-freshness-2-untyped",
	"docs/docs-freshness-2-working",
	"docs/docs-freshness-3-back-link",
	"docs/docs-freshness-3-date-only",
	"docs/docs-freshness-3-no-date",
	"docs/docs-freshness-5-edited",
	"docs/docs-freshness-5-unmarked",
	"docs/docs-freshness-8-doc",
	"docs/docs-freshness-8-source",
	"docs/docs-glossary-4-jargon",
	"docs/docs-links-2-decision",
	"docs/docs-links-2-rule",
	"docs/docs-links-3-claim",
	"docs/docs-links-3-path",
	"docs/docs-links-3-version",
	"docs/docs-samples-1-untested-step",
	"docs/docs-samples-2-folder",
	"docs/docs-samples-2-package",
	"docs/docs-samples-2-product-order",
	"docs/docs-samples-5-heading",
	"docs/docs-samples-5-page",
	"docs/docs-voice-1-dash",
	"docs/docs-voice-1-heading-case",
	"docs/docs-voice-2-filler",
	"docs/docs-voice-2-not-but",
	"env-files/public-env-names",
	"fuzz-targets/tests-generated-1",
	"layers/arch-ports-13",
	"layers/arch-ports-8",
	"licence-exceptions/allowlist",
	"licence-exceptions/exceptions",
	"licence-exceptions/spdx",
	"name-lists/access-patterns",
	"name-lists/contract-number",
	"name-lists/event-catalogue",
	"name-lists/event-samples",
	"name-lists/event-subscriptions",
	"name-lists/field-lists",
	"name-lists/live-reads",
	"name-lists/multi-step",
	"name-lists/record-header",
	"name-lists/role-mapping",
	"project-config/gates-own-rules-6-imports",
	"project-config/postgres-client-3-budget",
	"project-config/postgres-client-3-timeouts",
	"project-config/react-components-2-library",
	"project-config/react-performance-2-splitting",
	"project-config/service-outbox-1",
	"project-config/supply-licences-5",
	"project-config/tests-isolation-3-once",
	"project-config/ts-compiler-2",
	"project-config/ts-compiler-4",
	"project-config/ts-lint-config-2-pruned",
	"project-config/ts-lint-config-3-cache",
	"project-config/ts-lint-config-9-exact",
	"project-config/ts-lint-config-9-peer",
	"project-config/ts-modules-3-type",
	"project-config/ts-packages-1-exports",
	"project-config/ts-type-safety-8-types",
	"project-config/web-parts-18",
	"project-config/web-tokens-21-none",
	"project-config/web-tokens-21-twice",
	"sql-files/append-only",
	"sql-files/extensions",
	"sql-files/kept-schemas",
	"sql-files/landed",
	"sql-files/migrations",
	"sql-files/numbers",
	"sql-files/schema",
	"structure/arch-decisions-2",
	"structure/arch-layers-12",
	"structure/arch-ports-16",
	"structure/arch-ports-17",
	"structure/arch-ports-2",
	"structure/arch-shared-1",
	"structure/arch-shared-10",
	"structure/arch-shared-14",
	"structure/arch-shared-2",
	"structure/arch-structure-10",
	"structure/arch-structure-2",
	"structure/arch-structure-4",
	"structure/arch-structure-6",
	"structure/arch-structure-9",
	"structure/daemon-lifecycle-4",
	"structure/go-concurrency-6",
	"structure/go-layout-1",
	"structure/service-contract-18",
	"structure/sst-constructs-2",
	"structure/supply-intake-2",
	"structure/web-content-7",
	"unit-files/identity",
	"unit-files/image",
	"unit-files/keep-alive",
	"unit-files/ready",
	"unit-files/restart",
	"unit-files/sandbox",
	"unit-files/socket",
	"unit-files/templated",
	"unit-files/trust-line",
	"unit-files/well-formed",
	"web-budget/allowed-list-shrinks",
	"web-source/astro-build-1-static",
	"web-source/astro-lint-1-inline",
	"web-source/react-components-2-widgets",
	"web-source/web-accessibility-6-zoom",
	"copied-files/gates-measures-1-1",
	"copied-files/gates-measures-1-2",
	"dependency-records/supply-age-3",
	"dependency-records/supply-bumps-6",
	"dependency-records/supply-bumps-7",
	"dependency-records/supply-health-2",
	"dependency-records/supply-install-5",
	"dependency-records/supply-intake-10",
	"dependency-records/supply-intake-7",
	"layers/arch-layers-8",
	"measure-records/gates-command-9",
	"measure-records/gates-plants-14",
	"measure-records/gates-registry-10",
	"structure/store-schemas-1",
];
export const ORDINARY = [
	"design-values/web-content-8-colours",
	"design-values/web-content-8-hashes",
	"project-config/supply-age-5-age",
	"project-config/supply-age-5-pins",
	"project-config/supply-age-5-together",
	"project-config/supply-install-11-version",
	"stylesheets/web-tokens-11-mode",
	"stylesheets/web-tokens-11-override",
	"stylesheets/web-tokens-13",
	"stylesheets/web-tokens-17-undefined",
	"stylesheets/web-tokens-17-unread",
	"stylesheets/web-tokens-19-names",
	"stylesheets/web-tokens-19-values",
	"web-source/web-parts-20",
];
export const isStrict = (id) => !ORDINARY.includes(id);

// Whether a skip speaks of the very file, with a last day.
const names = (skip, file) => skip.until !== undefined && skip.in !== undefined && skip.in.includes(file);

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

// What becomes of a finding of the entry id at path, by the entry's terms and the project's skips on the day today:
//   finding   it is red
//   listed    it is printed, and the entry's level keeps it from being red
//   outside   the entry does not hold in that file
//   skipped   by holds a skip for each rule of the entry
// late holds the skips that would have cleared it, had they not ended, and wide those that would clear it, were the
// entry not strict.
export function weighed(id, path, { rules, level, files, exempt }, skips, today) {
	// Before all else: a path that leaves the project lies outside every glob and under every skip of the whole.
	if (!inside(path)) return { as: "finding", late: [], wide: [] };
	if ((files.length > 0 && !reaches(files, path)) || reaches(exempt, path)) return { as: "outside" };
	const speaks = (skip) => !isStrict(id) || names(skip, path);
	const holding = skips.filter((skip) => rules.includes(skip.rule) && misses(skip, skip.rule, path, today) === "");
	const by = rules.map((rule) => holding.find((skip) => skip.rule === rule && speaks(skip)));
	if (by.every((skip) => skip !== undefined)) return { as: "skipped", by };
	const late = skips.filter((skip) => rules.includes(skip.rule) && speaks(skip) && misses(skip, skip.rule, path, today) === "ended" && misses({ ...skip, until: undefined }, skip.rule, path, today) === "");
	return { as: level === "error" ? "finding" : "listed", late, wide: holding.filter((skip) => !speaks(skip)) };
}
