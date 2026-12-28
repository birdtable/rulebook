// arch.structure.8: a change that takes a file of a live path away names a contract test merged before it.
import { fresh, maybeMoved, NotJudged } from "./read.mjs";
import { matching, placed } from "./shared.mjs";

export function contractFirst(x) {
	const old = x.base();
	const gone = placed(x, old, x.set["live-paths"], "live-paths").filter((path) => !Object.hasOwn(x.files, path));
	if (!gone.length) return;
	const path = x.set["refactor-records"];
	if (maybeMoved(x.files, old, path)) throw new NotJudged(`${path} is not at the merge base`);
	const records = (files) => (Object.hasOwn(files, path) ? x.rows(path, "refactors", files) : []);
	const added = fresh(records(x.files), records(old), (r) => [r.paths, r.test, r.commit]);
	for (const file of gone) {
		const record = added.find((r) => Array.isArray(r.paths) && matching({ [file]: "" }, r.paths).length);
		if (!record) x.at(path, 1, `${file} is moved or removed: add a row with paths, test and commit`);
		else if (!Object.hasOwn(old, record.test)) x.at(path, x.line(path, record.test), `${record.test} is not at the base: the contract test is merged before the refactor`);
		else if (!/^[0-9a-f]{40}$/.test(record.commit)) x.at(path, x.line(path, record.test), "name the merged test's commit, all 40 digits");
	}
}
