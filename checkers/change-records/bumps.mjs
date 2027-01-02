// supply.bumps.1: a dependency bump is its own change: one direct bump, and nothing but what belongs to it.
import { own } from "./read.mjs";
import { matching, placed, required } from "./shared.mjs";

export const DEFAULTS = {
	// Name prefixes whose packages are bumped as one.
	families: [],
	// What a package manager writes beside a manifest, by file name.
	lockfiles: ["go.sum", "package-lock.json", "pnpm-lock.yaml", "pnpm-workspace.yaml", "yarn.lock", "bun.lock", "bun.lockb"],
};

const PARTS = ["dependencies", "devDependencies", "optionalDependencies", "peerDependencies"];

// The versions a manifest gives each dependency it names itself.
function versions(x, path, files) {
	if (path.endsWith("go.mod")) {
		return required(x, path, files).flatMap((name) => {
			const literal = name.replace(/[.+?^${}()|[\]\\*]/g, "\\$&");
			return [...files[path].matchAll(new RegExp(`(?:^|\\s)${literal}\\s+(v\\S+)`, "gm"))].map((m) => [name, m[1]]);
		});
	}
	const manifest = x.json(path, files);
	return PARTS.flatMap((part) => Object.entries(manifest?.[part] ?? {})).filter(([, range]) => !/^(workspace|file|link):/.test(String(range)));
}

export function alone(x) {
	const old = x.base();
	x.moved("manifests");
	const manifests = placed(x, old, x.set.manifests, "manifests");
	const sets = (path, files) => {
		const all = new Map();
		for (const [name, version] of versions(x, path, files)) all.set(name, (all.get(name) ?? new Set()).add(version));
		return all;
	};
	const same = (a, b) => a.size === b.size && [...a].every((v) => b.has(v));
	// Each manifest against itself: one that comes or goes bumps nothing.
	const moved = new Set();
	for (const path of manifests.filter((p) => own(x.files, p) && own(old, p))) {
		const [now, was] = [sets(path, x.files), sets(path, old)];
		for (const name of now.keys()) if (was.has(name) && !same(now.get(name), was.get(name))) moved.add(name);
	}
	const bumped = [...moved].sort();
	if (!bumped.length) return;
	const changed = manifests.filter((p) => own(x.files, p) && (!own(old, p) || x.digest(p) !== x.baseDigest(p)));
	const families = [x.set.families].flat();
	const units = new Set(bumped.map((name) => families.find((prefix) => name.startsWith(prefix)) ?? name));
	if (units.size > 1) {
		const path = changed[0] ?? manifests[0];
		x.at(path, 1, `${units.size} direct dependencies are bumped in one change (${bumped.join(", ")}): bump one in each change`);
	}
	const submodules = new Set([...x.submodules, ...x.baseSubmodules()]);
	const lockfiles = new Set([x.set.lockfiles].flat());
	const manifest = new Set(matching(Object.fromEntries([...Object.keys(x.files), ...Object.keys(old)].map((p) => [p, ""])), x.set.manifests));
	const beside = [...new Set([...Object.keys(x.files), ...Object.keys(old)])].sort().filter((p) => {
		if (manifest.has(p) || submodules.has(p) || lockfiles.has(p.split("/").at(-1)) || /(^|\/)vendor\//.test(p)) return false;
		return !own(x.files, p) || !own(old, p) || x.digest(p) !== x.baseDigest(p);
	});
	for (const path of beside) x.at(path, 1, `${path} changes beside the bump of ${bumped.join(", ")}: a bump is its own change`);
}
