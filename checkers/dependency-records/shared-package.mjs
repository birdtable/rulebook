// supply.bumps.6 and supply.bumps.7: a shared package says its version, moves its check tools with it and leaves
// the lint and compiler tools to its consumer.
import { filled, taken, unread } from "./shared.mjs";

export const DEFAULTS = {
	"check-tools": ["@arethetypeswrong/cli", "cspell", "dependency-cruiser", "eslint-plugin-*", "jscpd", "knip", "markdownlint-cli2", "publint", "typescript-eslint"],
	"peer-tools": ["@biomejs/biome", "eslint", "oxlint", "prettier", "stylelint", "typescript"],
};

const VERSION = /^\d+\.\d+\.\d+(-[0-9A-Za-z.-]+)?(\+[0-9A-Za-z.-]+)?$/;

export function versioned(x) {
	for (const path of taken(x, "shared-manifests")) {
		const version = x.json(path)?.version;
		if (!VERSION.test(String(version ?? ""))) x.at(path, 1, `${path} carries no version a consumer can pin`);
	}
}

// Whether a list of names, a `*` at its end taking any ending, holds a name.
function listed(x, key) {
	const list = x.set[key];
	if (!Array.isArray(list) || !list.every(filled)) unread(`${key} is not a list of names`);
	return (name) => list.some((one) => (one.endsWith("*") ? name.startsWith(one.slice(0, -1)) : name === one));
}

export function toolsPlaced(x) {
	const check = listed(x, "check-tools");
	const peer = listed(x, "peer-tools");
	for (const path of taken(x, "shared-manifests")) {
		const manifest = x.json(path);
		const part = (name) => Object.entries(manifest?.[name] ?? {});
		const line = (name) => x.line(path, name);
		const regular = new Set(part("dependencies").map(([name]) => name));
		const peers = new Map(part("peerDependencies"));
		const development = part("devDependencies").map(([name]) => name);
		for (const name of [...peers.keys(), ...development]) {
			if (check(name) && !regular.has(name)) x.at(path, line(name), `${name} is a check tool and not a regular dependency`);
		}
		for (const name of [...regular, ...development]) {
			if (peer(name) && !peers.has(name)) x.at(path, line(name), `${name} is a lint or compiler tool and not a peer`);
		}
		for (const name of regular) {
			if (peer(name) && peers.has(name)) x.at(path, line(name), `${name} is a peer and a regular dependency too`);
		}
		for (const [name, range] of peers) {
			if (peer(name) && ["", "*", "x", "latest"].includes(String(range).trim())) x.at(path, line(name), `${name} is a peer with no declared range`);
		}
	}
}
