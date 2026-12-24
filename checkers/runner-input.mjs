// For the checkers' tests: the input the runner builds, made from texts. before is the base's texts, left out
// where there is no merge base. A test that needs a digest no text gives passes its own under sha256.
import { createHash } from "node:crypto";

const side = (files) => ({
	files,
	sha256: Object.fromEntries(Object.entries(files).filter(([, text]) => text !== null).map(([path, text]) => [path, createHash("sha256").update(text).digest("hex")])),
});

export function asRunner({ before, files = {}, sha256, ...rest }) {
	const now = side(files);
	return { ...rest, ...now, sha256: { ...now.sha256, ...sha256 }, ...(before === undefined ? {} : { base: side(before) }) };
}
