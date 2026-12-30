// docs.samples.3: a change to what records the behaviour a user sees touches a document, or records why none.
import { fresh, NotJudged } from "./read.mjs";
import { filled, matching, placed } from "./shared.mjs";

export function touched(x) {
	const old = x.base();
	x.moved("behaviour-records", "documents");
	const differs = (path) => !Object.hasOwn(x.files, path) || !Object.hasOwn(old, path) || x.digest(path) !== x.baseDigest(path);
	const behaviour = placed(x, old, x.set["behaviour-records"], "behaviour-records");
	const surface = behaviour.filter(differs);
	if (!surface.length) return;
	const path = x.set["no-docs"];
	// Neither a behaviour record nor the record of no document is a document, whatever pattern takes it.
	const documents = [...matching(x.files, x.set.documents), ...matching(old, x.set.documents)];
	const touchedNow = documents.filter((file) => file !== path && !behaviour.includes(file) && differs(file));
	// A document that only a pattern added by this change takes does not stand for one the base's took.
	const held = x.had?.documents;
	const before = held === undefined ? undefined : [...matching(x.files, held), ...matching(old, held)];
	if (touchedNow.some((file) => before === undefined || before.includes(file))) return;
	if (touchedNow.length) throw new NotJudged(`${touchedNow[0]} is a document now and was not by the settings at the merge base`);
	const why = x.compare("no-docs");
	if (why) throw new NotJudged(why);
	const records = (files) => (Object.hasOwn(files, path) ? x.rows(path, "none", files) : []);
	const added = fresh(records(x.files), records(old), (r) => [r.path, r.why]).filter((r) => filled(r.why));
	for (const file of surface) {
		if (!added.some((r) => r.path === file)) x.at(file, 1, `${file} changes what a user sees: touch its document, or add a row with its path and why to ${path}`);
	}
}
