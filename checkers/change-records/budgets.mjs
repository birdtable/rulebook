// daemon.resilience.7: a recurring run has a record of budget and measure, measured again when it changes.
import { isDate, maybeMoved } from "./read.mjs";
import { filled, matching, placed } from "./shared.mjs";

const KINDS = [["cpu", "budget_cpu", "measured_cpu"], ["memory", "budget_memory", "measured_memory"]];

export function measured(x) {
	const old = x.base();
	placed(x, old, x.set["recurring-runs"], "recurring-runs");
	const runs = matching(x.files, x.set["recurring-runs"]);
	if (!runs.length) return;
	const path = x.set["run-budgets"];
	const rows = x.rows(path, "runs");
	if (maybeMoved(x.files, old, path)) x.skip(`${path} is not at the merge base`);
	const before = Object.hasOwn(old, path) ? x.rows(path, "runs", old) : [];
	for (const file of runs) {
		const row = rows.find((r) => r.run === file);
		if (!row) {
			x.at(file, 1, `a recurring run with no budget in ${path}`);
			continue;
		}
		const say = (message) => x.at(path, x.line(path, file), `${file}: ${message}`);
		for (const [kind, budget, seen] of KINDS) {
			if (typeof row[budget] !== "number" || typeof row[seen] !== "number") say(`give ${budget} and ${seen} as numbers`);
			else if (row[seen] > row[budget]) say(`the measured ${kind} is past its budget`);
		}
		if (!filled(row.machine) || !isDate(row.date)) say("give the machine and the date of the measure");
		const carried = (r) => ["measured_cpu", "measured_memory", "machine", "date"].every((key) => r[key] === row[key]);
		if (Object.hasOwn(old, file)) {
			const was = before.find((r) => r.run === file);
			if (was && carried(was) && x.digest(file) !== x.baseDigest(file)) say("the run changed and its measure did not: measure it again");
			continue;
		}
		// A run file the base lacks, under the measure of one that left, is that run renamed.
		const left = before.filter((r) => Object.hasOwn(old, r.run) && !Object.hasOwn(x.files, r.run) && carried(r));
		if (left.length && !left.some((r) => x.digest(file) === x.baseDigest(r.run))) say("the run moved and changed and its measure did not: measure it again");
	}
}
