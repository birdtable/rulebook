// supply.age.3: what is let through the age window says why, and nothing is let through without it.
import { isDate } from "./read.mjs";
import { filled } from "./shared.mjs";
import { topList } from "./yaml.mjs";

export const DEFAULTS = { workspace: "pnpm-workspace.yaml" };

const EXCLUDE = "minimumReleaseAgeExclude";

// The package a name of the lists is for, without its versions.
const bare = (name) => /^(@?[^@]+)/.exec(name)?.[1] ?? name;

export function waived(x) {
	const path = x.set["age-waivers"];
	const waivers = x.rows(path, "waivers");
	const security = x.rows(path, "security");
	const covered = new Set();
	const say = (value, message) => x.at(path, value === undefined ? 1 : x.line(path, value), message);
	for (const row of security) {
		if (!filled(row.package)) say(undefined, "a security skip names no package");
		else covered.add(row.package);
		if (!filled(row.advisory)) say(row.package, `${row.package ?? "a security skip"}: name the advisory's id as advisory`);
	}
	for (const row of waivers) {
		const packages = Array.isArray(row.packages) ? row.packages.filter(filled) : [];
		packages.forEach((name) => covered.add(name));
		const lacks = [];
		if (!packages.length) lacks.push("the packages it lets through");
		if (!filled(row.reason)) lacks.push("a reason");
		if (!filled(row.owner)) lacks.push("an owner");
		if (!isDate(row.clear)) lacks.push("the date all are clear (clear, as YYYY-MM-DD)");
		if (lacks.length) say(packages[0], `${packages[0] ?? "a waiver"}: the waiver lacks ${lacks.join(", ")}`);
	}
	const workspace = x.set.workspace;
	if (!Object.hasOwn(x.files, workspace)) return;
	for (const { name, line } of topList(x.text(workspace), EXCLUDE, workspace)) {
		// A row for the package covers its versions; a row for one version covers that one alone.
		if (!covered.has(name) && !covered.has(bare(name))) x.at(workspace, line, `${name} is in ${EXCLUDE} and no row of ${path} names it`);
	}
}
