// supply.install.5: a package whose peer range leaves out the installed major is overridden on record.
import { NotJudged } from "./read.mjs";
import { filled, majors } from "./shared.mjs";
import { lockFile, maps } from "./yaml.mjs";

export const DEFAULTS = { lockfile: "pnpm-lock.yaml", workspace: "pnpm-workspace.yaml" };

// pnpm parts a parent from its child at a ">" that is not one of a version selector: not after a space, "|" or "@".
const PARTS_AT = /(?<![ |@])>/;

const nameOf = (selector) => /^(@?[^@]+)/.exec(selector)?.[1] ?? selector;

// What the settings override, as "peer" or "package>peer": the lock file's overrides and the workspace's
// allowed peer versions.
function overridden(x, lock) {
	const keys = Object.keys(lock.overrides ?? {});
	const path = x.set.workspace;
	if (Object.hasOwn(x.files, path)) {
		const allowed = maps(x.text(path), path).peerDependencyRules?.allowedVersions;
		if (typeof allowed === "string") throw new NotJudged(`${path} writes allowedVersions in a form this entry does not read`);
		keys.push(...Object.keys(allowed ?? {}));
	}
	return keys.map((key) => key.split(PARTS_AT).map(nameOf));
}

export function peerLag(x) {
	const path = x.set.lockfile;
	const lock = lockFile(x, path);
	const packages = lock.packages ?? {};
	const snapshots = x.some(Object.entries(lock.snapshots ?? {}), path);
	const overrides = overridden(x, lock);
	const record = x.set["override-record"];
	let rows;
	const said = new Set();
	for (const [key, snapshot] of snapshots) {
		const id = key.split("(")[0];
		const ranges = packages[id]?.peerDependencies;
		if (!ranges) continue;
		const name = nameOf(id);
		for (const [peer, range] of Object.entries(ranges)) {
			const held = snapshot.dependencies?.[peer] ?? snapshot.optionalDependencies?.[peer];
			// An optional peer that is not installed lags nothing.
			if (held === undefined) continue;
			const version = held.split("(")[0].split("@").at(-1);
			const installed = /^(\d+)\./.exec(version)?.[1];
			const admitted = majors(range);
			if (installed === undefined || !admitted) {
				x.skip(`${path}: ${id} takes ${peer} ${range} and holds ${held}, which this entry does not compare`);
				continue;
			}
			if (admitted.some(([low, high]) => low <= Number(installed) && Number(installed) <= high)) continue;
			if (said.has(`${id} ${peer}`)) continue;
			said.add(`${id} ${peer}`);
			rows ??= x.rows(record, "overrides");
			const row = rows.find((r) => r.package === name && r.peer === peer && filled(r.reason));
			const override = overrides.some((parts) => parts.at(-1) === peer && (parts.length === 1 || parts[0] === name));
			if (row && override) continue;
			const lacks = [!override && "no override", !row && `no record in ${record}`].filter(Boolean).join(" and ");
			x.at(path, x.text(path).split("\n").findIndex((line) => line.includes(id)) + 1 || 1, `${id} takes ${peer} ${range}, not the installed ${version}, with ${lacks}`);
		}
	}
}
