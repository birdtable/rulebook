// arch.layers.14: a layer table names a family of packages by a folder and everything below it, with no other
// wildcard, and no row lists a package that a pattern in the table already covers.
import { NotJudged } from "./input.mjs";
import { dirname, list, matcher, spelled, sources } from "./modules.mjs";

export function family(x) {
	const rows = Object.entries(x.set.layers).flatMap(([row, patterns]) => list(patterns).map((written) => ({ row, written, is: spelled(written) })));
	if (!rows.length) throw new NotJudged("the layer table holds no row");
	const all = sources(x);
	if (!all.length) throw new NotJudged("the tree holds no source file");
	// The table is no file of the tree, so a finding lies on the first file the entry names.
	const at = (entry, message) => {
		const named = matcher(entry.written);
		x.at(all.find((p) => named(p) || named(dirname(p))) ?? all[0], "", message);
	};
	rows.forEach((entry, i) => {
		if (/[*?[{]/.test(entry.is.replace(/\/\*\*$/, ""))) return at(entry, `${entry.written} holds a wildcard other than a folder and everything below it`);
		const literal = !entry.is.endsWith("/**");
		const by = rows.find((other, j) => {
			if (j === i || !other.is.endsWith("/**")) return false;
			if (other.is === entry.is) return j < i;
			// Two patterns of different rows that overlap are for arch.layers.3, which names the files.
			return (literal || other.row === entry.row) && `${entry.is.replace(/\/\*\*$/, "")}/`.startsWith(other.is.slice(0, -2));
		});
		if (by) at(entry, `${entry.written} in ${entry.row} is already covered by ${by.written} in ${by.row}`);
	});
}
