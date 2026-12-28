// Loads one check and asks it for each of its entries, in a process of its own that may read the runner's
// private folder and nothing else. The runner starts it, and takes its answer from the fourth descriptor. What
// the check prints by itself goes nowhere. This is no sandbox: README.md says what is not held.
import { readFileSync, writeSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const ANSWER = 3;
const here = dirname(fileURLToPath(import.meta.url));

// Writes the answer whole and ends the process, whatever the check left running.
function answer(value) {
	const data = Buffer.from(JSON.stringify(value));
	for (let at = 0; at < data.length; ) at += writeSync(ANSWER, data, at);
	process.exit(0);
}

// Whether node holds this process: it may write neither in this folder nor in the one above, start nothing and
// read nothing above this folder.
function held() {
	const may = process.permission;
	return may !== undefined && !may.has("fs.write", here) && !may.has("fs.write", dirname(here)) && !may.has("child") && !may.has("fs.read", dirname(here));
}

const tableOf = (rows) => Object.freeze(Object.assign(Object.create(null), Object.fromEntries(rows)));

// The tracked files as the runner wrote them, so that nothing a check does to them reaches its next entry.
function treeOf({ files, sha256, links, submodules }) {
	const text = (at) => (at === null ? null : readFileSync(join(here, "texts", String(at)), "utf8"));
	return Object.freeze({
		files: tableOf(files.map(([path, at]) => [path, text(at)])),
		sha256: tableOf(sha256),
		links: tableOf(links),
		submodules: Object.freeze(submodules),
	});
}

async function ask(name) {
	if (!held()) return { unloaded: "node does not hold its process, so it was not loaded" };
	let module;
	try {
		const at = pathToFileURL(join(here, "checks", name, "check.mjs")).href;
		module = await import(at);
	} catch (e) {
		return { unloaded: `it could not be loaded: ${e?.message}` };
	}
	if (typeof module.check !== "function") return { unloaded: "it has no check(input)" };
	const input = JSON.parse(readFileSync(join(here, "input.json"), "utf8"));
	const tree = treeOf(input);
	const answers = [];
	for (const entry of input.entries[name]) {
		const part = entry.entry;
		try {
			answers.push({ part, answer: await module.check({ entries: [entry], ...tree }) });
		} catch (e) {
			answers.push({ part, broke: String(e?.message) });
		}
	}
	return { answers };
}

answer(await ask(process.argv[2]));
