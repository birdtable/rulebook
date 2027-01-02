// Checks on the environment files of a repository. Nothing here reads a disk or starts a program.
import { NotJudged, openInput } from "./input.mjs";

const ENV_FILE = /(^|\/)(\.env(\.[^/]+)?|[^/]+\.env)$/;
const PUBLIC_FILE = /(^|[./_-])public([./_-]|$)/i;
// The prefixes a bundler or a framework inlines into what the browser gets.
const PUBLIC_NAME = /^(VITE|NEXT_PUBLIC|PUBLIC|REACT_APP|NUXT_PUBLIC|EXPO_PUBLIC|GATSBY|VUE_APP)_/;
const SECRET = /(^|_)(SECRET|PASSWORD|PASSWD|TOKEN|PRIVATE_KEY|ACCESS_KEY|API_?KEY|CREDENTIALS?)(_|$)/i;
const ASSIGNED = /^\s*(?:export\s+)?([A-Za-z_][A-Za-z0-9_.]*)\s*[=:]/;

// A value is not read: the name alone says a secret is kept where everyone can read it.
function publicEnvNames({ files, at }) {
	if (!Object.keys(files).length) throw new NotJudged("there is no file to judge");
	// Only an environment file is read: any other may have no text, and asking for it loses the whole entry.
	for (const path of Object.keys(files)) {
		const name = path.split("/").pop();
		if (!ENV_FILE.test(path)) continue;
		files[path].split("\n").forEach((line, i) => {
			const key = ASSIGNED.exec(line)?.[1];
			if (!key || !SECRET.test(key) || !(PUBLIC_NAME.test(key) || PUBLIC_FILE.test(name))) return;
			at(path, i + 1, `${key} is named like a secret and ${PUBLIC_NAME.test(key) ? "its prefix puts it in the bundle" : "its file is public"}`);
		});
	}
}

export const ENTRIES = { "public-env-names": publicEnvNames };

/**
 * input: {entries: [{entry}], files: {path: text}}.
 */
export function check(input) {
	input = openInput(input);
	const findings = [];
	const notJudged = [];
	for (const { entry } of input.entries) {
		if (!Object.hasOwn(ENTRIES, entry)) {
			notJudged.push({ entry, reason: "no such entry" });
			continue;
		}
		const found = [];
		try {
			ENTRIES[entry]({ files: input.files, at: (path, line, message) => found.push({ entry, path, line, message }) });
			findings.push(...found);
		} catch (e) {
			notJudged.push({ entry, reason: e instanceof NotJudged ? e.message : `the input has an unexpected shape: ${e.message}` });
		}
	}
	return { findings, notJudged };
}
