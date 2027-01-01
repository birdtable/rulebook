// supply.health.2: a prerelease, or a 0.x package a browser gets, comes only through a pilot with a way out.
import { filled, majors, required, taken } from "./shared.mjs";
import { lockFile } from "./yaml.mjs";

export const DEFAULTS = { lockfile: "pnpm-lock.yaml" };

// What goes into production; a development dependency does not.
const SHIPPED = ["dependencies", "optionalDependencies"];

const PRERELEASE = /\d+\.\d+\.\d+-[0-9A-Za-z]/;

// The version a catalogue gave, as the lock file holds it for the manifest's folder.
function catalogued(x, path, one) {
	const folder = path.includes("/") ? path.slice(0, path.lastIndexOf("/")) : ".";
	const version = lockFile(x, x.set.lockfile).importers?.[folder]?.[one.part]?.[one.key]?.version;
	return version?.split("(")[0];
}

export function preStable(x) {
	const manifests = taken(x, "manifests");
	const browser = [x.set["browser-manifests"]].flat();
	// An empty place is a project with no browser program; one emptied since the merge base is still said.
	if (!browser.length) x.moved("browser-manifests");
	const inBrowser = new Set(browser.length ? taken(x, "browser-manifests") : []);
	let pilots;
	const record = x.set["pilot-record"];
	for (const path of new Set([...manifests, ...inBrowser])) {
		for (const one of required(x, path, SHIPPED)) {
			const go = path.endsWith("go.mod");
			let version = one.version;
			if (version.startsWith("catalog:")) version = catalogued(x, path, one) ?? version;
			let why;
			if (go) why = PRERELEASE.test(version) ? "a prerelease or pseudo-version" : undefined;
			else {
				const range = majors(version);
				if (PRERELEASE.test(version)) why = "a prerelease";
				else if (!range || ["", "*", "x"].includes(version.trim())) {
					x.skip(`${path} writes ${one.name} as ${JSON.stringify(one.version)}, which is not a version this entry reads`);
				} else if (inBrowser.has(path) && range.some(([low]) => low === 0)) why = "a 0.x browser dependency";
			}
			if (!why) continue;
			pilots ??= x.rows(record, "pilots");
			const pilot = pilots.find((row) => row.name === one.name);
			if (!pilot) x.at(path, one.line, `${one.name} ${version} is ${why} with no pilot in ${record}`);
			else if (!filled(pilot.removal)) x.at(record, x.line(record, one.name), `${one.name}: the pilot names no removal path as removal`);
		}
	}
}
