// A made-up release and a made-up project for the runner's tests, each in a folder of its own.
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { cpSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { devNull, tmpdir } from "node:os";
import { delimiter, dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

export const CONFIG = ".gragas/presets/rulebook-checks/checks.json";
export const PIN = ".gragas/pin.json";
export const WAIVERS = ".gragas/waivers.jsonl";
// The line of a run that was named no base ref, as most of the tests are.
export const UNSET = "rulebook-checks: no merge base, so nothing was compared with one: GRAGAS_BASE_REF is not set: on this step, set it to the branch this one merges into, such as origin/main";
const checkers = fileURLToPath(new URL("../..", import.meta.url));

const sha = (data) => `sha256:${createHash("sha256").update(data).digest("hex")}`;

export function folder(t) {
	const at = realpathSync.native(mkdtempSync(join(tmpdir(), "runner-test-")));
	t.after(() => rmSync(at, { recursive: true, force: true }));
	return at;
}

export function put(root, files) {
	for (const [path, data] of Object.entries(files)) {
		mkdirSync(dirname(join(root, path)), { recursive: true });
		writeFileSync(join(root, path), data);
	}
}

// The digest a release's table gives a check's folder, worked out here by itself.
function digestOf(root) {
	const paths = readdirSync(root, { recursive: true, withFileTypes: true })
		.filter((e) => e.isFile())
		.map((e) => join(e.parentPath ?? e.path, e.name).slice(root.length + 1).replaceAll("\\", "/"))
		.sort();
	return sha(paths.map((path) => `${sha(readFileSync(join(root, path)))} ${path}\n`).join(""));
}

// A release that holds the runner and the checks given, each as {file: text}. A check given as true is the
// rulebook's own of that name. edits changes lines of the runner's copy, each [from, to], and from has to be there.
export function release(t, checks, edits = []) {
	const root = folder(t);
	for (const file of ["run.mjs", "runner.mjs", "rules.mjs", "one.mjs"]) cpSync(join(checkers, "rulebook-checks", file), join(root, "checkers/rulebook-checks", file));
	const runner = join(root, "checkers/rulebook-checks/runner.mjs");
	for (const [from, to] of edits) {
		const text = readFileSync(runner, "utf8");
		if (!text.includes(from)) throw new Error(`runner.mjs does not hold ${from}`);
		writeFileSync(runner, text.replace(from, to));
	}
	const rows = Object.entries(checks).map(([name, files]) => {
		if (files === true) for (const file of ["check.mjs", "input.mjs"]) cpSync(join(checkers, name, file), join(root, "checkers", name, file));
		else put(join(root, "checkers", name), files);
		return { digest: digestOf(join(root, "checkers", name)), licence: "Apache-2.0", name, publisher: "acme", tool: "rulebook-checks" };
	});
	const table = rows.map((row) => `${JSON.stringify(row)}\n`).join("");
	put(root, { "checkers.jsonl": table });
	return { root, table: sha(table), run: join(root, "checkers/rulebook-checks/run.mjs") };
}

const quiet = { GIT_CONFIG_GLOBAL: devNull, GIT_CONFIG_NOSYSTEM: "1" };

export function git(root, ...args) {
	const ran = spawnSync("git", ["-c", "user.name=a", "-c", "user.email=a@example.com", "-c", "commit.gpgsign=false", ...args], { cwd: root, env: { ...process.env, ...quiet }, encoding: "utf8" });
	if (ran.status !== 0) throw new Error(`git ${args.join(" ")}: ${ran.stderr}`);
	return ran.stdout.trim();
}

// The four members every entry of a config holds. more adds to them, or sets one another way.
export const entry = (more) => ({ rules: ["a.rule.1"], level: "error", files: [], exempt: [], ...more });
export const configOf = (checks) => JSON.stringify({ checks });
export const config = (...ids) => configOf(Object.fromEntries(ids.map((id) => [id, entry()])));

// A pin with a line of skip for each of some, each of the whole project and with no last day but for what it says.
export const pin = (some = [], entry = { publishers: ["acme"] }) =>
	JSON.stringify({ format: 1, rulebooks: [{ name: "lark", source: "npm", version: "1.2.3", ...entry }], tags: [], skip: some.map((one) => ({ rule: "a.rule.1", reason: "A reason.", ...one })) });
// What a line with a last day holds beside its rule.
export const until = (day, more) => ({ until: day, reason: "a reason", owner: "me", ...more });

// A project whose one commit holds files, with a config that switches on ids.
export function project(t, files, ...ids) {
	const root = folder(t);
	git(root, "init", "-q");
	git(root, "config", "core.autocrlf", "false");
	put(root, { [PIN]: pin(), [CONFIG]: config(...ids), ...files });
	commit(root);
	return root;
}

export function commit(root) {
	git(root, "add", "-A");
	git(root, "commit", "-q", "-m", "a");
}

// Starts the runner as a CI step does. temp is the folder it has for temporary files, input what its stdin holds. lines
// are what it printed but for UNSET, which said holds.
export function run(t, of, at, { args = ["--config", CONFIG, "--table", of.table], node = [], env = {}, path = [], input } = {}) {
	const temp = folder(t);
	const ran = spawnSync(process.execPath, [...node, of.run, ...args], {
		cwd: at,
		env: { PATH: [...path, process.env.PATH].join(delimiter), SYSTEMROOT: process.env.SYSTEMROOT ?? "", TMPDIR: temp, TMP: temp, TEMP: temp, ...env },
		encoding: "utf8",
		input,
		timeout: 60000,
	});
	return { code: ran.status, lines: ran.stdout.split("\n").slice(0, -1).filter((line) => line !== UNSET), said: ran.stdout + ran.stderr, left: readdirSync(temp) };
}
