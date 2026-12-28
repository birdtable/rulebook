// supply.intake.8: each row of a ban list names its way back and the family it covers.
import { maybeMoved } from "./read.mjs";
import { filled } from "./shared.mjs";

export function banList(x) {
	const path = x.set["banned-libraries"];
	const rows = x.some(x.rows(path, "banned"), path);
	const say = (row, message) => x.at(path, x.line(path, row.name), `${row.name}: ${message}`);
	const family = (row) => (Array.isArray(row.family) ? row.family.filter(filled) : []);
	for (const row of rows) {
		if (!filled(row.name)) x.at(path, 1, "a row of the ban list names no library");
		if (!filled(row.trigger)) say(row, "name the trigger that brings it back: a version, a need or a threshold");
		if (!family(row).length) say(row, "list the family the ban covers");
	}
	let old;
	try {
		old = x.base();
	} catch {
		x.skip("there is no merge base: a family that lost a member is not seen");
		return;
	}
	if (maybeMoved(x.files, old, path)) x.skip(`${path} is not at the merge base`);
	if (!Object.hasOwn(old, path)) return;
	for (const was of x.rows(path, "banned", old)) {
		const now = rows.find((row) => row.name === was.name);
		if (!now) continue;
		const lost = family(was).filter((member) => !family(now).includes(member));
		if (lost.length) say(now, `the family no longer covers ${lost.join(", ")}`);
	}
}
