// supply.intake.3: a new module brings its record.
import { isDate, NotJudged } from "./read.mjs";
import { filled, placed, required } from "./shared.mjs";

export const DEFAULTS = {
	licences: ["0BSD", "Apache-2.0", "BSD-2-Clause", "BSD-3-Clause", "ISC", "MIT"],
	releaseDays: 365,
};

// Each module a manifest requires that no manifest at the base did, with the first manifest naming it.
function added(x) {
	const old = x.base();
	x.moved("manifests");
	const manifests = placed(x, old, x.set.manifests, "manifests");
	const had = new Set(manifests.filter((m) => Object.hasOwn(old, m)).flatMap((m) => required(x, m, old)));
	const out = new Map();
	for (const m of manifests.filter((m) => Object.hasOwn(x.files, m))) {
		for (const name of required(x, m, x.files)) if (!had.has(name) && !out.has(name)) out.set(name, m);
	}
	return out;
}

export function newModule(x) {
	const fresh = added(x);
	if (!fresh.size) return;
	const path = x.set["intake-record"];
	const rows = x.rows(path, "intake");
	const limit = x.json(path).max_modules;
	if (!Number.isFinite(x.set.releaseDays)) throw new NotJudged("releaseDays is not a number");
	if (!Array.isArray(x.set.licences)) throw new NotJudged("licences is not a list");
	for (const [name, manifest] of fresh) {
		const row = rows.find((r) => r.name === name);
		if (!row) {
			x.at(manifest, 1, `${name} is new and has no intake record in ${path}`);
			continue;
		}
		const say = (message) => x.at(path, x.line(path, name), `${name}: ${message}`);
		if (!x.set.licences.includes(row.licence)) say(`the licence ${row.licence ?? "(none)"} is not one of the permissive ones`);
		if (!isDate(row.last_release)) say("give the date of its last release or push as last_release");
		else if ((Date.parse(x.today()) - Date.parse(row.last_release)) / 86400000 > x.set.releaseDays) say(`no release or push since ${row.last_release}`);
		if (!(row.maintainers > 1) && !filled(row.organisation)) say("it needs more than one maintainer, or a named organisation");
		if (typeof limit !== "number") x.skip(`${path} states no max_modules`);
		else if (typeof row.modules !== "number") say("give the size of its module graph as modules");
		else if (row.modules > limit) say(`its graph of ${row.modules} modules is past the limit of ${limit}`);
		if (!filled(row.why)) say("say in why what the standard library lacks");
	}
}
