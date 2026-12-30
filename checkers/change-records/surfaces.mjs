// web.delivery.5: a surface the change adds has a row in the signature record.
import { isDate } from "./read.mjs";
import { filled, matching, placed } from "./shared.mjs";

export function signed(x) {
	const old = x.base();
	x.moved("surfaces");
	const fresh = placed(x, old, x.set.surfaces, "surfaces").filter((path) => !Object.hasOwn(old, path));
	if (!fresh.length) return;
	const rows = x.rows(x.set["surface-signatures"], "signed");
	for (const path of fresh) {
		const whole = rows.some((r) => r.surface === path && filled(r.by) && isDate(r.date));
		if (!whole) x.at(path, 1, `a new surface: ${x.set["surface-signatures"]} needs a row with its surface, by and date`);
	}
}
