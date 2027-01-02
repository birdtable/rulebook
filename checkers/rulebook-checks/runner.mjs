// Runs the checks a project's config switches on, over the files of the commit that is checked out. It starts
// git, and node for each check, loads nothing of the project, and parses only the config, the pin, the
// release's own table and what a check answers. No check is loaded into this process.
//
// Before a line of a check runs, the release's table is held to the digest the command line gives, and the
// check's files to its row. What was compared is what runs: the bytes go from the one read into a private
// folder, and are loaded from there, by one.mjs, under node's --permission. That is no sandbox: README.md says
// what it does not hold.
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { accessSync, closeSync, constants, existsSync, fstatSync, lstatSync, mkdirSync, mkdtempSync, openSync, readSync, readdirSync, readlinkSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { delimiter, dirname, extname, isAbsolute, join, relative, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { Stop, inside, isGlob, madeFault, matches, mayHaveRun, pinOf, placesFault, refFault, termsOf, weighed, wellFormed } from "./rules.mjs";

const FILE_BYTES = 32 * 1024 * 1024;
const ALL_BYTES = 512 * 1024 * 1024;
const MOST_FILES = 200000;
// All the made files of a run together.
const MADE_FILES = MOST_FILES;
const MADE_BYTES = ALL_BYTES;
const PART_BYTES = 1024 * 1024;
const MESSAGE = 2000;
const ANSWER_BYTES = 16 * 1024 * 1024;
const LIMIT_MS = 120000;
const PERMISSION = "--permission";

const TOOL = "rulebook-checks";
const TABLE = "checkers.jsonl";
const PIN = ".gragas/pin.json";
// The variable gragas check takes the branch from that this one merges into.
const BASE_REF = "GRAGAS_BASE_REF";
// No exception is read from these. One that is there would be taken for one that counts.
const LEFT_OVER = [".gragas/waivers.jsonl", ".gragas/waivers.yaml"];
const SLUG = /^[a-z0-9][a-z0-9-]*$/;
const DIGEST = /^sha256:[0-9a-f]{64}$/;
const USAGE = "run.mjs --config <file> --table sha256:<digest> [--worktree]";

// The variables that stay in the environment: git and the folder for temporary files are found by them. Every
// other one is taken out, a token and the paths of the CI's own command files too. A check's process has none.
const KEPT = ["PATH", "HOME", "TMPDIR", "TMP", "TEMP", "SYSTEMROOT", "WINDIR", "USERPROFILE"];
// The variables by which node takes in code before the first line of this program.
const BEFORE_US = ["NODE_OPTIONS", "NODE_COMPILE_CACHE"];
// What an entry may hold beside its options in a later form. A config that needs one is not for this program.
const NOT_YET = ["one"];

// One file can't be read as it has to be. `missing` says that nothing is there.
class Unread extends Error {
	constructor(message, missing = false) {
		super(message);
		this.missing = missing;
	}
}

const isObject = (v) => typeof v === "object" && v !== null && !Array.isArray(v);
const hexOf = (data) => createHash("sha256").update(data).digest("hex");
const digestOf = (data) => `sha256:${hexOf(data)}`;
const byBytes = (a, b) => Buffer.compare(Buffer.from(a), Buffer.from(b));
const some = (paths) => `${paths.slice(0, 5).join(", ")}${paths.length > 5 ? ", ..." : ""}`;

// Text for a line of output: no line end or other control character, no invisible mark, no CI command.
const shown = (text) =>
	Array.from(String(text))
		.slice(0, MESSAGE)
		.join("")
		.replace(/[\p{Cc}\p{Cf}\p{Zl}\p{Zp}\p{Cs}]/gu, (c) => `\\u{${c.codePointAt(0).toString(16)}}`)
		.replace(/##(?=\[|vso\[)/gi, "#\\u{23}");

// Every line begins with the tool's name, so none begins with what a check or a path says. It gives nothing back: a
// caller that ends with it has no value, and not the stream's own answer.
const say = (line) => {
	process.stdout.write(`${TOOL}: ${shown(line)}\n`);
};

// The text of bytes, null where they are not UTF-8.
function decoded(data) {
	try {
		return new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(data);
	} catch {
		return null;
	}
}

// A file's text, null where its bytes are no text: a zero byte is in none.
const textOf = (data) => (data.includes(0) ? null : decoded(data));

// ---- reading a file

// Whether the folder root holds path, both with their links followed.
function holds(root, path) {
	const way = relative(root, path);
	return way === "" || (way !== ".." && !way.startsWith(`..${sep}`) && !isAbsolute(way));
}

function look(path, said) {
	try {
		return lstatSync(path, { bigint: true });
	} catch (e) {
		if (e.code === "ENOENT" || e.code === "ENOTDIR") throw new Unread(`${said} is not there`, true);
		throw new Unread(`${said} could not be read (${e.code})`);
	}
}

const same = (a, b) => a.ino === b.ino && a.dev === b.dev;
const unchanged = (a, b) => same(a, b) && a.size === b.size && a.mtimeNs === b.mtimeNs && a.ctimeNs === b.ctimeNs;

// The folders on the way to path, each a folder and no link.
function way(root, path) {
	const out = [];
	let at = root;
	for (const part of path.split("/")) {
		at = join(at, part);
		const stat = look(at, path);
		if (!stat.isDirectory()) throw new Unread(`${path} does not lie in plain folders`);
		out.push([at, stat]);
	}
	return out;
}

function above(root, path) {
	const cut = path.lastIndexOf("/");
	return cut < 0 ? [] : way(root, path.slice(0, cut));
}

function held(steps, path) {
	for (const [at, stat] of steps) if (!same(look(at, path), stat)) throw new Unread(`${path} changed while it was read`);
}

// Reads the plain file at path once, no link at any step, and hands its bytes on part by part. begin is
// given the size, and gives back what takes the parts.
function readOnce(root, path, begin) {
	const changed = () => new Unread(`${path} changed while it was read`);
	const steps = above(root, path);
	const full = join(root, path);
	const before = look(full, path);
	if (!before.isFile()) throw new Unread(`${path} is not a plain file`);
	const take = begin(Number(before.size));
	let fd;
	try {
		// Windows has neither flag: there the looks before and after hold it alone.
		fd = openSync(full, constants.O_RDONLY | (constants.O_NOFOLLOW ?? 0) | (constants.O_NONBLOCK ?? 0));
	} catch (e) {
		throw new Unread(`${path} could not be opened (${e.code})`);
	}
	try {
		if (!unchanged(before, fstatSync(fd, { bigint: true }))) throw changed();
		const part = Buffer.alloc(Math.min(Number(before.size), PART_BYTES) + 1);
		let size = 0n;
		for (let got; (got = readSync(fd, part, 0, part.length, null)) > 0; ) {
			size += BigInt(got);
			if (size > before.size) throw changed();
			take(part.subarray(0, got));
		}
		if (size !== before.size || !unchanged(before, fstatSync(fd, { bigint: true }))) throw changed();
		held(steps, path);
		if (!same(look(full, path), before)) throw changed();
	} catch (e) {
		if (e instanceof Unread) throw e;
		throw new Unread(`${path} could not be read (${e.code})`);
	} finally {
		closeSync(fd);
	}
}

// The bytes of one file of the project's settings or of the release.
function readPlain(root, path) {
	const parts = [];
	readOnce(root, path, (size) => {
		if (size > FILE_BYTES) throw new Unread(`${path} is larger than ${FILE_BYTES} bytes`);
		return (part) => parts.push(Buffer.from(part));
	});
	return Buffer.concat(parts);
}

// The name git gives a file's bytes. A repository names its objects by one of two hashes, told by their length.
const blobHash = (id, size) => createHash(id.length === 64 ? "sha256" : "sha1").update(`blob ${size}\0`);

// One tracked file: its digest, its text or null, and the name git would give its bytes now. id is the name
// git holds for it. A file over the bound is read through for its digest, and has no text.
function readTracked(root, path, id) {
	const sum = createHash("sha256");
	const parts = [];
	let blob;
	let kept = true;
	readOnce(root, path, (size) => {
		blob = blobHash(id, size);
		kept = size <= FILE_BYTES;
		return (part) => {
			blob.update(part);
			sum.update(part);
			if (kept) parts.push(Buffer.from(part));
		};
	});
	return { sha256: sum.digest("hex"), blob: blob.digest("hex"), text: kept ? textOf(Buffer.concat(parts)) : null };
}

// One tracked link. Its text says where it leads. What is there is never opened. A checkout that makes no
// links holds that text as a plain file.
function readLink(root, path, id) {
	const steps = above(root, path);
	const full = join(root, path);
	const before = look(full, path);
	let data;
	if (before.isFile()) data = readPlain(root, path);
	else if (before.isSymbolicLink()) data = readlinkSync(full, { encoding: "buffer" });
	else throw new Unread(`${path} is not the link git tracks`);
	held(steps, path);
	if (!same(look(full, path), before)) throw new Unread(`${path} changed while it was read`);
	return { sha256: hexOf(data), blob: blobHash(id, data.length).update(data).digest("hex"), text: null, link: textOf(data) };
}

// Every file below a folder, by its path from root, sorted. Anything but a plain file or folder is refused. over
// is what more than most files are.
function filesBelow(root, folder, most = MOST_FILES, over = Unread) {
	const steps = way(root, folder);
	const out = [];
	const walk = (at) => {
		for (const entry of readdirSync(join(root, at), { withFileTypes: true })) {
			const path = `${at}/${entry.name}`;
			if (entry.isDirectory()) walk(path);
			else if (entry.isFile()) out.push(path);
			else throw new Unread(`${path} is not a plain file`);
			if (out.length > most) throw new over(`${folder} holds more than ${most} files`);
		}
	};
	walk(folder);
	held(steps, folder);
	return out.sort(byBytes);
}

// ---- what the CI made

// A path as a file system that tells no large letter from a small one, or one form of a letter from another, may
// take it.
const folded = (path) => path.normalize("NFD").toUpperCase().toLowerCase();

// One made file, read once. A link is not followed, and one over the bound has no text.
function readMade(root, path) {
	try {
		above(root, path);
	} catch (e) {
		if (!(e instanceof Unread)) throw e;
		throw new Unread(e.missing ? `${path} is not there` : `${path} does not lie in plain folders`);
	}
	if (look(join(root, path), path).isSymbolicLink()) throw new Unread(`${path} is a link`);
	const sum = createHash("sha256");
	const parts = [];
	let bytes;
	readOnce(root, path, (size) => {
		bytes = size;
		return (part) => {
			sum.update(part);
			if (size <= FILE_BYTES) parts.push(Buffer.from(part));
		};
	});
	return { path, sha256: sum.digest("hex"), bytes, text: bytes <= FILE_BYTES ? textOf(Buffer.concat(parts)) : null };
}

// What reads the made file or folder at a path. Each file is read once, however many entries name it, and all of
// them together are held to the bounds: past one the run ends, and no check is given a shorter list. A made file is
// none git tracks, by its own path, by one above it or by one below it.
function madeReader(root, tracked) {
	const known = new Set();
	const folders = new Set();
	for (const path of tracked.map(folded)) {
		known.add(path);
		for (let cut = path.lastIndexOf("/"); cut > 0; cut = path.lastIndexOf("/", cut - 1)) folders.add(path.slice(0, cut));
	}
	const files = new Map();
	let bytes = 0;
	const untracked = (path) => {
		const parts = folded(path).split("/");
		if (parts.some((_, i) => known.has(parts.slice(0, i + 1).join("/")))) throw new Unread(`${path} is tracked by git, and a made file is not`);
	};
	const file = (path) => {
		if (files.has(path)) return files.get(path);
		untracked(path);
		const one = readMade(root, path);
		bytes += one.text === null ? 0 : one.bytes;
		files.set(path, one);
		if (files.size > MADE_FILES) throw new Stop(`the made files are more than ${MADE_FILES}`);
		if (bytes > MADE_BYTES) throw new Stop(`the made files hold more than ${MADE_BYTES} bytes of text`);
		return one;
	};
	const folder = (path) => {
		const name = path.slice(0, -1);
		untracked(name);
		if (folders.has(folded(name))) throw new Unread(`${path} holds what git tracks, and a made file is not tracked`);
		const listed = () => filesBelow(root, name, MADE_FILES, Stop);
		const paths = listed();
		const read = paths.map(file);
		if (listed().join("\0") !== paths.join("\0")) throw new Unread(`${path} changed while it was read`);
		return { path, files: read };
	};
	return (path) => {
		try {
			return path.endsWith("/") ? folder(path) : file(path);
		} catch (e) {
			if (e instanceof Unread || e instanceof Stop || e.code === undefined) throw e;
			throw new Unread(`${path} could not be read (${e.code})`);
		}
	};
}

// By entry the made files it names, as its check is given them, or why it is not judged. The files git tracks are
// those of the commit and those of the index.
function madeOf(git, project, tree, entries) {
	const asking = entries.filter(({ made }) => Object.keys(made).length > 0);
	if (asking.length === 0) return new Map();
	const read = madeReader(project, [...Object.keys(tree.files), ...git("ls-files", "-z").split("\0").filter((path) => path !== "")]);
	return new Map(
		asking.map(({ id, made }) => {
			const given = [];
			for (const name of Object.keys(made).sort(byBytes)) {
				try {
					given.push([name, read(made[name])]);
				} catch (e) {
					if (!(e instanceof Unread)) throw e;
					return [id, { why: `made.${name}: ${e.message}` }];
				}
			}
			return [id, { made: Object.fromEntries(given) }];
		}),
	);
}

// ---- the command line, the config and the pin

function commandLine(args) {
	const given = new Map();
	const wrong = () => new Stop(`the command is ${USAGE}, each word once`);
	for (let i = 0; i < args.length; i++) {
		const name = args[i];
		if (given.has(name)) throw wrong();
		if (name === "--worktree") given.set(name, true);
		else if ((name === "--config" || name === "--table") && args[i + 1] !== undefined) given.set(name, args[++i]);
		else throw wrong();
	}
	const config = given.get("--config");
	const table = given.get("--table");
	if (config === undefined || !inside(config)) throw new Stop("--config names no file inside the project");
	if (table === undefined || !DIGEST.test(table)) throw new Stop("--table is not sha256: and 64 small hex digits; gragas check prints the whole line");
	return { config, table, worktree: given.has("--worktree") };
}

function parsed(data, said) {
	let value;
	try {
		value = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(data));
	} catch {
		throw new Stop(`${said} is not JSON`);
	}
	if (!isObject(value)) throw new Stop(`${said} is not a JSON object`);
	return value;
}

function read(root, path, said = path) {
	try {
		return readPlain(root, path);
	} catch (e) {
		if (e instanceof Unread) throw new Stop(`${said}: ${e.message}`);
		throw e;
	}
}

// One entry of the config: "<check>/<part>", its terms, which stay here, the options and places its check is given,
// and the made files it names. made_by says to people what makes them, and no check is given it. about says which
// tracked files the entry is about, and the runner alone reads it.
// The day is the run's own, never the config's.
function entryOf(id, held) {
	const [checker, part, more] = id.split("/");
	if (more !== undefined || !SLUG.test(checker) || !SLUG.test(part ?? "")) throw new Stop(`the config: ${id} is not <check>/<part>`);
	if (!isObject(held)) throw new Stop(`the config: ${id} has no options`);
	const { terms, options: { places = {}, made = {}, made_by, about, ...options } } = termsOf(id, held);
	const fault = placesFault(places) || madeFault(made);
	if (fault !== "") throw new Stop(`the config: ${id} ${fault}`);
	const named = Array.isArray(about) && about.length > 0 && about.every((glob) => isGlob(glob) && !glob.split("/").some((part) => part === "." || part === ".."));
	if (about !== undefined && !named) throw new Stop(`the config: ${id} holds no list of globs in about, of names, *, ? and **`);
	if (Object.hasOwn(options, "today")) throw new Stop(`the config: ${id} sets today, which is the day of the run`);
	const unknown = NOT_YET.filter((name) => Object.hasOwn(options, name));
	if (unknown.length > 0) throw new Stop(`the config: ${id} holds ${unknown.join(" and ")}, which this program does not know: it is an older one than the config, so install the release the pin names`);
	return { id, checker, part, terms, options, places, made, about };
}

function configured(data, said) {
	const { checks, ...others } = parsed(data, said);
	if (Object.keys(others).length > 0) throw new Stop(`${said} holds ${Object.keys(others).join(" and ")}, which this program does not know`);
	if (!isObject(checks) || Object.keys(checks).length === 0) throw new Stop(`${said} switches on no check`);
	return Object.keys(checks).sort(byBytes).map((id) => entryOf(id, checks[id]));
}

// ---- the checks, as the installed release holds them

// The rows of the release's table, by name. The bytes the digest is taken over are the bytes parsed.
function rowsOf(release, want) {
	const said = `the installed release's ${TABLE}`;
	const data = read(release, TABLE, said);
	if (digestOf(data) !== want) throw new Stop(`${said} is not the one --table names: install the release the pin names, and run gragas check for the line`);
	const rows = new Map();
	for (const line of data.toString("utf8").split("\n")) {
		if (line === "") continue;
		const row = parsed(Buffer.from(line), `a line of ${said}`);
		// A name is held to its form before a path is made of it.
		if (typeof row.name !== "string" || !SLUG.test(row.name) || rows.has(row.name)) throw new Stop(`${said} names a check in a form this program does not take`);
		rows.set(row.name, row);
	}
	return rows;
}

// The digest of a check's folder as gragas computes it: a line for each file, in byte order of the path.
function folderDigest(files) {
	const lines = [...files].sort(([a], [b]) => byBytes(a, b));
	return digestOf(lines.map(([path, data]) => `${digestOf(data)} ${path}\n`).join(""));
}

// The files of the check a row names, by their path in its folder. The row's digest is over all of them, so
// one file too many is as wrong as a changed one.
function codeOf(release, row) {
	const folder = `checkers/${row.name}`;
	const files = new Map();
	let bytes = 0;
	for (const path of filesBelow(release, folder)) {
		const data = readPlain(release, path);
		bytes += data.length;
		if (bytes > ALL_BYTES) throw new Unread(`${folder} holds more than ${ALL_BYTES} bytes`);
		files.set(path.slice(folder.length + 1), data);
	}
	if (typeof row.digest !== "string" || folderDigest(files) !== row.digest) throw new Unread(`${folder} does not hold the files its row in ${TABLE} was written for`);
	return files;
}

// What the entries need of the release: the files of each check, and why a check may not run.
function heldChecks({ release, table, publishers, entries }) {
	const rows = rowsOf(release, table);
	const code = new Map();
	const barred = new Map();
	for (const name of new Set(entries.map((e) => e.checker))) {
		const row = rows.get(name);
		// The tool says how a check is run, never that it may.
		if (row === undefined || row.tool !== TOOL) {
			barred.set(name, `the installed release has no check ${name} for this program: install the release the pin names`);
			continue;
		}
		if (typeof row.publisher !== "string" || !publishers.has(row.publisher)) {
			barred.set(name, `the check is by ${row.publisher}, a publisher ${PIN} does not name, so it was not run: gragas check says what to do`);
			continue;
		}
		try {
			code.set(name, codeOf(release, row));
		} catch (e) {
			if (!(e instanceof Unread)) throw e;
			barred.set(name, `the installed release: ${e.message}: install it again`);
		}
	}
	return { code, barred };
}

// ---- git

// The repository the project lies in: the nearest folder upwards that holds .git.
function repositoryOf(project) {
	for (let at = project; ; at = dirname(at)) {
		if (existsSync(join(at, ".git"))) return at;
		if (dirname(at) === at) throw new Stop("the project lies in no git repository");
	}
}

// git as the machine has it: from a folder PATH names whole, never one of the repository's and never one that
// a package manager fills.
function gitProgram(repository) {
	const name = process.platform === "win32" ? "git.exe" : "git";
	const ours = (path) => holds(repository, path) || path.split(sep).includes("node_modules");
	for (const named of (process.env.PATH ?? "").split(delimiter)) {
		if (!isAbsolute(named)) continue;
		try {
			const folder = realpathSync.native(named);
			const program = join(folder, name);
			const end = realpathSync.native(program);
			accessSync(end, constants.X_OK);
			if (lstatSync(end).isFile() && ![named, folder, end].some(ours)) return program;
		} catch {
			// nothing of that name there
		}
	}
	throw new Stop("git was not found in a folder of PATH outside the repository");
}

// What git answers in the project's folder: with no monitor program, no lock, no replaced object and no fetching.
// The environment has no GIT_ setting left when this is called.
function gitOf(project, repository) {
	const program = gitProgram(repository);
	const env = { ...process.env, GIT_NO_LAZY_FETCH: "1", GIT_TERMINAL_PROMPT: "0" };
	const flags = ["--no-replace-objects", "--no-optional-locks", "--literal-pathspecs", "-c", "core.fsmonitor=false"];
	const bytes = (input, ...args) => {
		const ran = spawnSync(program, [...flags, ...args], { cwd: project, env, input, maxBuffer: ALL_BYTES, windowsHide: true, shell: false });
		if (ran.error) throw new Stop(`git could not be run (${ran.error.code})`);
		if (ran.status !== 0) throw Object.assign(new Stop(`git ${args[0]} ended with ${ran.status}: ${ran.stderr.toString("utf8").trim().slice(0, 400)}`), { status: ran.status });
		return ran.stdout;
	};
	const git = (...args) => {
		const text = decoded(bytes("", ...args));
		if (text === null) throw new Stop(`git ${args[0]} gave a path that is not UTF-8`);
		return text;
	};
	return Object.assign(git, { bytes });
}

const LINK = "120000";
const MODULE = "160000";

// What git lists below the project: the commit's files, or with worktree those of the index.
function listed(git, commit) {
	const out = commit === undefined ? git("ls-files", "-s", "-z") : git("ls-tree", "-r", "-z", commit);
	return out.split("\0").filter((r) => r !== "").map((record) => {
		const tab = record.indexOf("\t");
		const [mode, second, third] = record.slice(0, tab).split(" ");
		const path = record.slice(tab + 1);
		if (path.split("/").some((part) => ["", ".", ".."].includes(part))) throw new Stop(`git lists ${path}, which is no path inside the project`);
		if (commit === undefined && third !== "0") throw new Stop(`${path} is in a merge that isn't finished`);
		return { mode, id: commit === undefined ? second : third, path };
	});
}

const tableOf = (map) => Object.freeze(Object.assign(Object.create(null), Object.fromEntries(map)));

// The files of one commit, added one by one, in the form the checks are given them. Nothing in it can be changed by a
// check, so each finds what the first one found.
function newTree() {
	const files = new Map();
	const sha256 = new Map();
	const links = new Map();
	const submodules = [];
	let bytes = 0;
	return {
		module(path, id) {
			files.set(path, null);
			sha256.set(path, hexOf(id));
			submodules.push(path);
		},
		file(path, one) {
			bytes += one.text === null ? 0 : Buffer.byteLength(one.text);
			if (bytes > ALL_BYTES) throw new Stop(`the tracked files hold more than ${ALL_BYTES} bytes of text`);
			files.set(path, one.text);
			sha256.set(path, one.sha256);
			if (typeof one.link === "string") links.set(path, one.link);
		},
		done: () => Object.freeze({ files: tableOf(files), sha256: tableOf(sha256), links: tableOf(links), submodules: Object.freeze(submodules) }),
	};
}

// A file and a link can have the same bytes, and only one of them has a text.
const heldAs = (mode, id) => `${mode === LINK ? "link" : "file"} ${id}`;

// The tracked files as the checks are given them. commit is the commit whose files they have to be. Without
// one they are taken as the working tree has them, and a file that is gone is left out. known takes each file whose
// bytes are those git holds, by heldAs.
function trackedFiles(git, project, commit, known) {
	const tree = newTree();
	const changed = [];
	const rows = listed(git, commit);
	if (rows.length === 0) throw new Stop("git tracks no file here");
	if (rows.length > MOST_FILES) throw new Stop(`git tracks more than ${MOST_FILES} files here`);
	for (const { mode, id, path } of rows) {
		if (mode === MODULE) {
			tree.module(path, id);
			continue;
		}
		let one;
		try {
			one = mode === LINK ? readLink(project, path, id) : readTracked(project, path, id);
		} catch (e) {
			if (!(e instanceof Unread)) throw e;
			if (!e.missing) throw new Stop(`a tracked file: ${e.message}`);
			changed.push(path);
			continue;
		}
		if (one.blob !== id) changed.push(path);
		else known.set(heldAs(mode, id), one);
		tree.file(path, one);
	}
	if (commit !== undefined && changed.length > 0) {
		throw new Stop(`${changed.length} tracked files are not the commit's (${some(changed)}): something changed them after the checkout, or the checkout itself did. On a machine of your own --worktree judges them as they are`);
	}
	return tree.done();
}

// The bytes of the objects git holds under ids, each held to its name.
function blobsOf(git, ids) {
	const out = new Map();
	if (ids.length === 0) return out;
	const data = git.bytes(`${ids.join("\n")}\n`, "cat-file", "--batch");
	let at = 0;
	for (const id of ids) {
		const end = data.indexOf("\n", at);
		const [name, kind, size] = data.subarray(at, Math.max(end, at)).toString("latin1").split(" ");
		if (name !== id || kind !== "blob" || !/^[0-9]+$/.test(size ?? "")) throw new Stop(`this clone does not hold the object ${id}`);
		at = end + 1 + Number(size);
		const blob = data.subarray(end + 1, at++);
		if (blob.length !== Number(size) || blobHash(id, blob.length).update(blob).digest("hex") !== id) throw new Stop(`git gave other bytes for the object ${id}`);
		out.set(id, blob);
	}
	return out;
}

// The files of the merge base, as trackedFiles gives those of now. A project that was not there yet has none.
function filesAt(git, commit, known) {
	const rows = listed(git, commit);
	if (rows.length > MOST_FILES) throw new Stop(`git tracks more than ${MOST_FILES} files there`);
	const blobs = blobsOf(git, [...new Set(rows.filter(({ mode, id }) => mode !== MODULE && !known.has(heldAs(mode, id))).map(({ id }) => id))]);
	const tree = newTree();
	for (const { mode, id, path } of rows) {
		if (mode === MODULE) {
			tree.module(path, id);
			continue;
		}
		const data = blobs.get(id);
		const read = () => (mode === LINK ? { sha256: hexOf(data), text: null, link: textOf(data) } : { sha256: hexOf(data), text: data.length <= FILE_BYTES ? textOf(data) : null });
		tree.file(path, known.get(heldAs(mode, id)) ?? read());
	}
	return tree.done();
}

// Ends the run where ref is not one ref of this clone. HEAD and a commit's whole id are taken as they are. The commit
// git reads for ref is the one that ref holds, and a name that is no ref's is a commit's first digits or one git keeps
// itself, such as FETCH_HEAD.
function oneRef(git, ref) {
	if (ref === "HEAD") return;
	if (/^(?:[0-9a-f]{40}|[0-9a-f]{64})$/i.test(ref) && ref.length === (git("rev-parse", "--show-object-format").trim() === "sha1" ? 40 : 64)) return;
	const all = [ref, `refs/${ref}`, `refs/tags/${ref}`, `refs/heads/${ref}`, `refs/remotes/${ref}`, `refs/remotes/${ref}/HEAD`].filter((name) => name.startsWith("refs/"));
	const there = new Map(git("for-each-ref", "--format=%(refname) %(objectname)", ...all).split("\n").map((line) => line.split(" ")));
	const full = ref.startsWith("refs/");
	if (full && !there.has(ref)) throw new Stop(`${BASE_REF}: this clone has no ref ${ref}: fetch it, or name one it has`);
	const names = full ? [ref] : all.filter((name) => there.has(name));
	if (names.length > 1) throw new Stop(`${BASE_REF}: ${ref} stands for more than one ref, ${names.join(" and ")}: write the ref in full, such as ${names.at(-1)}`);
	const tip = tipOf(git, ref);
	if (tip === undefined) return;
	if (names.length === 0) {
		const digits = /^(?:.+-g)?([0-9a-f]{4,64})$/i.exec(ref)?.[1].toLowerCase();
		if ((digits !== undefined && tip.startsWith(digits)) || ["@", "FETCH_HEAD", "ORIG_HEAD", "MERGE_HEAD"].includes(ref)) return;
		throw new Stop(`${BASE_REF}: git finds a commit for ${ref}, and no ref of this clone has that very name: write a ref as git for-each-ref lists it, or a commit's full id`);
	}
	if (tipOf(git, there.get(names[0])) !== tip) throw new Stop(`${BASE_REF}: git reads another commit for ${ref} than ${names[0]} holds: write the commit's full id`);
}

// The commit git reads for a name, undefined where it finds none.
function tipOf(git, name) {
	try {
		return git("rev-parse", "--verify", "--end-of-options", `${name}^{commit}`).trim();
	} catch (e) {
		if (!(e instanceof Stop)) throw e;
		return undefined;
	}
}

// The commit both sides come from, or why there is none. A cut history would answer with a wrong commit, so a shallow
// clone is asked nothing.
function mergeBase(git, ref) {
	if (git("rev-parse", "--is-shallow-repository").trim() !== "false") return { why: "this clone is shallow: fetch its whole history, with fetch-depth: 0 on the checkout step" };
	const tip = tipOf(git, ref);
	if (tip === undefined) return { why: `this clone has no commit ${ref}, which ${BASE_REF} names: fetch it` };
	let bases;
	try {
		bases = git("merge-base", "--all", tip, "HEAD").split("\n").filter((line) => line !== "");
	} catch (e) {
		// 1 is git's answer for two histories with no commit in common.
		if (e.status !== 1) throw e;
		bases = [];
	}
	return bases.length === 1 ? { commit: bases[0] } : { why: `${ref} and HEAD have ${bases.length === 0 ? "no merge base" : "more than one merge base"}` };
}

// The files of the merge base, or undefined with a line that says why there are none. Whatever hinders the reading is
// said, and never leaves a base that looks like the files of now. git lists what lies below the project's folder, by
// the path it has now, so a project that isn't at the top could have stood elsewhere at the merge base, unseen.
function baseOf(git, ref, commit, known, atTop) {
	const none = (why) => say(`no merge base, so nothing was compared with one: ${why}`);
	if ((ref ?? "") === "") return none(`${BASE_REF} is not set: on this step, set it to the branch this one merges into, such as origin/main`);
	const fault = refFault(ref);
	if (fault !== "") throw new Stop(`${BASE_REF} ${fault}`);
	if (!atTop) return none("the project's folder is not the top of its repository");
	oneRef(git, ref);
	try {
		const found = mergeBase(git, ref);
		if (found.why !== undefined) return none(found.why);
		const tree = filesAt(git, found.commit, known);
		if (found.commit === commit) say(`the merge base of ${ref} and HEAD is HEAD itself, so there is no change to compare`);
		return tree;
	} catch (e) {
		if (!(e instanceof Stop)) throw e;
		return none(e.message);
	}
}

// Why a config the merge base lacks may have stood there under another path, "" where nothing says so. One that was
// moved together with what it names would else begin every comparison anew.
function maybeMoved(base, config, tree) {
	const ran = Object.hasOwn(base.files, PIN) ? mayHaveRun(base.files[PIN]) : "";
	if (ran !== "") return `its ${PIN} ${ran}`;
	const name = config.slice(config.lastIndexOf("/") + 1);
	const paths = Object.keys(base.files);
	const twin = paths.find((path) => path.endsWith(`/${name}`) || path === name);
	if (twin !== undefined) return `it has ${twin}`;
	const gone = paths.find((path) => extname(path) === extname(config) && !Object.hasOwn(tree.files, path));
	return gone === undefined ? "" : `${gone}, which it has, is gone`;
}

// By entry the options and places the config gave it at the merge base, as baseOptions and basePlaces: {} where it gave
// none, null where that can't be known, which is said. Without a merge base no entry has either.
function settingsAt(base, config, entries, tree) {
	const out = new Map();
	if (base === undefined) return out;
	const all = (value) => new Map(entries.map(({ id }) => [id, { baseOptions: value, basePlaces: value }]));
	const said = `${config} at the merge base`;
	const unread = (why) => say(`what the entries held at the merge base is not known: ${why}`);
	if (!Object.hasOwn(base.files, config)) {
		const why = maybeMoved(base, config, tree);
		if (why !== "") {
			unread(`it has no ${config}, and ${why}`);
			return all(null);
		}
		say(`the merge base has no ${config}, and no ${PIN} that names a publisher of checks: the project had no checks there`);
		return all({});
	}
	let checks;
	try {
		if (base.files[config] === null) throw new Stop(`${said} is no plain file of text`);
		({ checks } = parsed(Buffer.from(base.files[config]), said));
		if (!isObject(checks)) throw new Stop(`${said} holds no checks`);
	} catch (e) {
		if (!(e instanceof Stop)) throw e;
		unread(e.message);
		return all(null);
	}
	for (const { id } of entries) {
		const held = Object.hasOwn(checks, id) ? checks[id] : {};
		if (!isObject(held)) {
			unread(`${said}: ${id} has no options`);
			out.set(id, { baseOptions: null, basePlaces: null });
			continue;
		}
		const { rules, level, files, exempt, places = {}, made, made_by, about, one, ...baseOptions } = held;
		const fault = placesFault(places);
		if (fault !== "") unread(`${said}: ${id} ${fault}`);
		out.set(id, { baseOptions, basePlaces: fault === "" ? places : null });
	}
	return out;
}

// The publishers of checks a person of the project said yes to, which can only refuse, and the project's skips. A
// tracked pin is taken as it was held to the commit and is not opened again. run has refused one that isn't tracked,
// but with --worktree.
function pinIn(project, tree) {
	const text = Object.hasOwn(tree.files, PIN) ? tree.files[PIN] : textOf(read(project, PIN));
	if (text === null) throw new Stop(`${PIN} is no plain file of text`);
	return pinOf(text, PIN);
}

// Ends the run where a file of LEFT_OVER is there, tracked or not, whatever it is.
function noneLeftOver(project, tree) {
	for (const path of LEFT_OVER) {
		let there = Object.keys(tree.files).some((one) => one === path || one.startsWith(`${path}/`));
		try {
			look(join(project, path), path);
			there = true;
		} catch (e) {
			if (!(e instanceof Unread)) throw e;
			if (!e.missing) throw new Stop(e.message);
		}
		if (there) throw new Stop(`${path} is not read: delete it. An exception is a line of skip in ${PIN}`);
	}
}

// ---- judging

// The private folder, with all that a check's process reads: the program that loads it, the held checks, and
// the input. Each text is a file of its own under a number of the runner's, so no path of the project's is made
// there, and no one string holds them all. It holds plain files alone, which this program wrote.
function laid(folder, { code, asks, tree, base, commit }) {
	const put = (path, data) => {
		const at = join(folder, path);
		mkdirSync(dirname(at), { recursive: true, mode: 0o700 });
		writeFileSync(at, data, { flag: "wx", mode: 0o600 });
	};
	// With a manifest of its own the folder takes no setting from one above it.
	put("package.json", "{}\n");
	put("one.mjs", readPlain(dirname(fileURLToPath(import.meta.url)), "one.mjs"));
	for (const [name, files] of code) for (const [path, data] of files) put(`checks/${name}/${path}`, data);
	mkdirSync(join(folder, "texts"), { mode: 0o700 });
	// Each text once, by its digest: most files are the merge base's too.
	const numbers = new Map();
	const numberOf = (sum, text) => {
		if (text === null) return null;
		if (!numbers.has(sum)) {
			put(`texts/${numbers.size}`, text);
			numbers.set(sum, numbers.size);
		}
		return numbers.get(sum);
	};
	const numbered = ({ files, sha256, links, submodules }) => ({
		files: Object.entries(files).map(([path, text]) => [path, numberOf(sha256[path], text)]),
		sha256: Object.entries(sha256),
		links: Object.entries(links),
		submodules,
	});
	const fileOf = ({ text, ...one }) => ({ ...one, text: numberOf(one.sha256, text) });
	const madeFiles = (made) => Object.fromEntries(Object.entries(made).map(([name, one]) => [name, one.files === undefined ? fileOf(one) : { ...one, files: one.files.map(fileOf) }]));
	const entries = asks.map(([name, its]) => [name, its.map((entry) => ({ ...entry, made: madeFiles(entry.made) }))]);
	const input = { entries: Object.fromEntries(entries), ...numbered(tree), ...(base === undefined ? {} : { base: numbered(base) }), ...(commit === undefined ? {} : { commit }) };
	put("input.json", JSON.stringify(input));
}

// Runs one check in a process of its own and gives its answer, or why there is none. The process may read the
// private folder and nothing else, has no variable of this one's, and is given no descriptor but the answer's.
// An answer counts only from a process that ended by itself with 0, inside the time and the size.
function asked(folder, name) {
	const ran = spawnSync(process.execPath, [PERMISSION, `--allow-fs-read=${folder}`, join(folder, "one.mjs"), name], {
		cwd: folder,
		env: {},
		stdio: ["ignore", "ignore", "ignore", "pipe"],
		timeout: LIMIT_MS,
		// A check can take no notice of a softer signal.
		killSignal: "SIGKILL",
		maxBuffer: ANSWER_BYTES,
		windowsHide: true,
		shell: false,
	});
	if (ran.error?.code === "ETIMEDOUT") return { unloaded: `it took more than ${LIMIT_MS / 1000} seconds` };
	if (ran.error?.code === "ENOBUFS") return { unloaded: `its answer is larger than ${ANSWER_BYTES} bytes` };
	if (ran.error) return { unloaded: `it could not be run (${ran.error.code})` };
	if (ran.signal !== null) return { unloaded: `it was ended by ${ran.signal}` };
	if (ran.status !== 0) return { unloaded: `it ended with ${ran.status}` };
	try {
		const got = JSON.parse(ran.output[3].toString("utf8"));
		if (isObject(got) && (typeof got.unloaded === "string" || Array.isArray(got.answers))) return got;
	} catch {
		// said below
	}
	return { unloaded: "it ended without an answer in the form asked" };
}

// What a check's one answer says of its entries. Every entry starts as not judged. An answer for an entry not
// given, two for one, or none for one leaves all of them so. own marks what a check that ran to its end says it
// could not judge, and nothing else: it is set here alone, and never told by the words.
function judged(got, entries) {
	const findings = [];
	const notes = [];
	const notJudged = [];
	const none = (reason) => ({ findings: [], notes: [], notJudged: entries.map(({ id }) => ({ id, reason: `${reason}; next: gragas explain ${TOOL} ${id}` })) });
	if (got.unloaded !== undefined) return none(`the check gave nothing: ${got.unloaded}`);
	const byPart = new Map();
	for (const one of got.answers) {
		if (!isObject(one) || !entries.some((e) => e.part === one.part) || byPart.has(one.part)) return none("the check gave nothing: the check answered what it was not asked, or one entry twice");
		byPart.set(one.part, one);
	}
	if (byPart.size !== entries.length) return none("the check gave nothing: the check left an entry without an answer");
	for (const { id, part } of entries) {
		const { answer, broke } = byPart.get(part);
		const explained = (reason, own = false) => notJudged.push({ id, own, reason: `${reason}; next: gragas explain ${TOOL} ${id}` });
		if (typeof broke === "string") explained(`the check broke off: ${broke}`);
		else if (!wellFormed(answer, part)) explained("the check gave an answer of another form");
		else {
			for (const { path, line, message } of answer.findings) findings.push({ id, path, line, message });
			for (const { message } of answer.notes ?? []) notes.push({ id, message });
			for (const { reason } of answer.notJudged) explained(reason, true);
		}
	}
	return { findings, notes, notJudged };
}

// Judges the entries of one check after another, and says what each check found when it ends, so that what one
// does takes nothing from another. Gives back the counts and the first entry with a red finding.
function judge({ folder, code, barred, entries, tree, base, baseSettings, made, skips, today, commit }) {
	const termsBy = new Map(entries.map(({ id, terms }) => [id, terms]));
	const byCheck = new Map();
	for (const entry of entries) byCheck.set(entry.checker, [...(byCheck.get(entry.checker) ?? []), entry]);
	// An entry whose made files can't be given is not asked of its check.
	const askable = (its) => its.filter(({ id }) => made.get(id)?.why === undefined);
	const asks = [...byCheck]
		.filter(([name, its]) => !barred.has(name) && askable(its).length > 0)
		.map(([name, its]) => [name, askable(its).map(({ id, part, options, places }) => ({ entry: part, options: { ...options, today }, places, ...baseSettings.get(id), made: made.get(id)?.made ?? {} }))]);
	laid(folder, { code, asks, tree, base, commit });
	const count = { findings: 0, listed: 0, skipped: 0, outside: 0, notJudged: 0, first: undefined };
	for (const [name, its] of byCheck) {
		const { findings, notes, notJudged } = barred.has(name)
			? { findings: [], notes: [], notJudged: its.map(({ id }) => ({ id, reason: barred.get(name) })) }
			: askable(its).length === 0
				? { findings: [], notes: [], notJudged: [] }
				: judged(asked(folder, name), askable(its));
		for (const { id } of its) {
			const why = barred.has(name) ? undefined : made.get(id)?.why;
			if (why !== undefined) notJudged.push({ id, reason: `${why}; next: gragas explain ${TOOL} ${id}` });
		}
		const outside = new Map();
		for (const { id, path, line, message } of findings) {
			const terms = termsBy.get(id);
			const { as, by, late = [], wide = [] } = weighed(id, path, terms, skips, today);
			if (as === "outside") outside.set(id, (outside.get(id) ?? 0) + 1);
			else if (as === "skipped") say(`skipped ${id} ${path}:${line} by ${by.map(({ n, until }) => `skip ${n}${until === undefined ? ", no last day" : ` until ${until}`}`).join("; ")}`);
			else say(`${as === "listed" ? terms.level : "finding"} ${id} ${path}:${line} ${message}`);
			for (const { n, until } of late) say(`expired ${id} ${path}:${line} was skipped by skip ${n} until ${until}`);
			for (const { n } of wide) say(`kept ${id} ${path}:${line} skip ${n} does not excuse it: write a line with until that names this file in its in`);
			count[as === "finding" ? "findings" : as]++;
			if (as === "finding") count.first ??= id;
		}
		for (const [id, n] of outside) say(`outside ${id}: ${n}`);
		// No finding and no verdict: it moves no count, and no term and no skip is held to it.
		for (const { id, message } of notes) say(`note ${id} ${message}`);
		for (const { id, own, reason } of notJudged) {
			const { level } = termsBy.get(id);
			const red = own !== true || level === "error";
			say(red ? `not judged ${id} ${reason}` : `${level} ${id} not judged: ${reason}`);
			count[red ? "notJudged" : "listed"]++;
		}
	}
	return count;
}

// ---- the run

// Takes every variable out of the environment but the few this program needs.
function clearEnvironment() {
	const known = (name) => (process.platform === "win32" ? name.toUpperCase() : name);
	const early = BEFORE_US.find((name) => (process.env[name] ?? "") !== "");
	if (early !== undefined) throw new Stop(`${early} is set, and node takes in code by it before this program: empty ${early} on this step`);
	if (process.execArgv.length > 0) throw new Stop("node was given arguments before run.mjs, and can take in code by them: leave them out");
	for (const name of Object.keys(process.env)) if (!KEPT.includes(known(name))) delete process.env[name];
}

// A folder for the checks: new, open to its owner alone, and outside the repository. node reads a * in the path
// it is allowed as any ending, which would open more than the folder.
function privateFolder(repository) {
	const parent = realpathSync.native(tmpdir());
	if (holds(repository, parent)) throw new Stop("the folder for temporary files lies in the repository");
	if (parent.includes("*")) throw new Stop("the path of the folder for temporary files holds a *");
	return mkdtempSync(join(parent, `${TOOL}-`));
}

function run(args, keep) {
	const ref = process.env[BASE_REF];
	clearEnvironment();
	if (!process.allowedNodeEnvironmentFlags.has(PERMISSION)) throw new Stop(`this node has no ${PERMISSION}: run a newer one`);
	const { config, table, worktree } = commandLine(args);
	const project = realpathSync.native(process.cwd());
	const release = realpathSync.native(fileURLToPath(new URL("../..", import.meta.url)));
	const every = configured(read(project, config), config);
	const repository = repositoryOf(project);
	const git = gitOf(project, repository);
	const commit = worktree ? undefined : git("rev-parse", "--verify", "--end-of-options", "HEAD^{commit}").trim();
	const known = new Map();
	const tree = trackedFiles(git, project, commit, known);
	// One that git does not track there, ignored or written by an earlier step, is no part of the commit the last line
	// names.
	const loose = worktree ? [] : [config, PIN].filter((path) => !Object.hasOwn(tree.files, path));
	if (loose.length > 0) throw new Stop(`not among the commit's files: ${loose.join(", ")}. Commit what is named, or on a machine of your own pass --worktree`);
	noneLeftOver(project, tree);
	const { publishers, skips } = pinIn(project, tree);
	// An entry whose subject no tracked file is has nothing to be judged over: it is named and counted, never asked,
	// and it does not move the exit.
	const paths = Object.keys(tree.files);
	const entries = every.filter(({ about }) => about === undefined || about.some((glob) => paths.some((path) => matches(glob, path))));
	const absent = every.filter((entry) => !entries.includes(entry));
	for (const { id, terms, about } of absent) say(`not here ${id}: ${terms.rules.join(", ")} not judged, as no tracked file is ${about.join(" or ")}`);
	const { code, barred } = heldChecks({ release, table, publishers: new Set(publishers), entries });
	const base = baseOf(git, ref, commit, known, project === repository);
	const baseSettings = settingsAt(base, config, entries, tree);
	const made = madeOf(git, project, tree, entries.filter(({ checker }) => !barred.has(checker)));
	const folder = privateFolder(repository);
	keep(folder);
	const today = new Date().toISOString().slice(0, 10);
	const { findings, listed, skipped, outside, notJudged, first } = judge({ folder, code, barred, entries, tree, base, baseSettings, made, skips, today, commit });
	say(`${Object.keys(tree.files).length} tracked files, ${every.length} entries: ${findings} findings, ${notJudged} not judged; not red: ${listed} listed, ${skipped} skipped, ${outside} outside${absent.length === 0 ? "" : `, ${absent.length} not here`}`);
	if (first !== undefined) say(`gragas explain ${TOOL} ${first} says which rule asks for it`);
	say(worktree ? "the working tree was judged, not a commit" : `judged: the commit ${commit}`);
	return findings + notJudged > 0 ? 1 : 0;
}

// The program. It ends with 0 where nothing is red, 1 for a red finding or an entry that wasn't judged, and 2 where
// the run could not be made. No check runs in this process.
export function main() {
	let folder;
	try {
		process.exitCode = run(process.argv.slice(2), (at) => (folder = at));
	} catch (e) {
		process.exitCode = 2;
		say(`nothing was judged: ${e instanceof Stop ? e.message : e?.stack}`);
	} finally {
		try {
			if (folder !== undefined) rmSync(folder, { recursive: true, force: true });
		} catch (e) {
			say(`the folder ${folder} could not be removed (${e.code})`);
		}
	}
}
