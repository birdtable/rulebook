// docs.samples.3: a change to what records the behaviour a user sees touches a document, or records why none.
import { fresh, maybeMoved, NotJudged } from "./read.mjs";
import { filled, matching, placed } from "./shared.mjs";

export function touched(x) {
	const old = x.base();
	const differs = (path) => !Object.hasOwn(x.files, path) || !Object.hasOwn(old, path) || x.digest(path) !== x.baseDigest(path);
	const behaviour = placed(x, old, x.set["behaviour-records"], "behaviour-records");
	const surface = behaviour.filter(differs);
	if (!surface.length) return;
	const path = x.set["no-docs"];
	// Neither a behaviour record nor the record of no document is a document, whatever pattern takes it.
	const documents = [...matching(x.files, x.set.documents), ...matching(old, x.set.documents)];
	if (documents.some((file) => file !== path && !behaviour.includes(file) && differs(file))) return;
	if (maybeMoved(x.files, old, path)) throw new NotJudged(`${path} is not at the merge base`);
	const records = (files) => (Object.hasOwn(files, path) ? x.rows(path, "none", files) : []);
	const added = fresh(records(x.files), records(old), (r) => [r.path, r.why]).filter((r) => filled(r.why));
	for (const file of surface) {
		if (!added.some((r) => r.path === file)) x.at(file, 1, `${file} changes what a user sees: touch its document, or add a row with its path and why to ${path}`);
	}
}
