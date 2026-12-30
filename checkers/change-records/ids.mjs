import { NotJudged } from "./read.mjs";
// arch.decisions.5: an id the change adds is not a counter, and no id stands twice.
import { matching } from "./shared.mjs";

export const DEFAULTS = {
	// The id a heading opens with: letters and a number, or a slug.
	heading: "^#{1,6}[ \\t]+([A-Z]{1,6}[-_]?\\d+(?!\\.?\\d)|[a-z0-9]+(?:-[a-z0-9]+)+|\\d+(?!\\.?\\d))\\b",
};

// A number, or a short prefix and a number: the next one free is taken by two branches alike.
const COUNTER = /^(?:[A-Za-z]{0,6}[-_.]?)?\d+$/;

function ids(x, files) {
	const out = [];
	for (const path of matching(files, x.set["id-files"])) {
		const lines = String(files[path]).split("\n");
		lines.forEach((text, i) => {
			const found = new RegExp(x.set.heading).exec(text);
			if (found && found[1] === undefined) throw new NotJudged("heading has no group that takes the id");
			if (found) out.push({ id: found[1], path, line: i + 1 });
		});
	}
	return out;
}

export function slugs(x) {
	x.base();
	x.moved("id-files");
	const had = new Set(ids(x, x.base()).map((row) => row.id));
	const seen = new Set();
	for (const row of x.some(ids(x, x.files), "the id files")) {
		if (seen.has(row.id)) x.at(row.path, row.line, `${row.id} stands twice`);
		seen.add(row.id);
		if (!had.has(row.id) && COUNTER.test(row.id)) x.at(row.path, row.line, `${row.id} is a number taken on a branch: give a slug`);
	}
}
