// How a check reads the runner's input. Every folder of a check(input) checker holds this same file.
// Nothing here reads a disk or starts a program.
//
// input: {entries: [{entry, options?, places?, made?}], files: {path: text or null}, sha256?: {path: digest},
// links?: {path: the link's own text}, submodules?: [path], base?: {files, sha256?, links?, submodules?}}.
// files holds every tracked file, null where it is there without text. With no merge base there is no base.
import { posix } from "node:path";

export class NotJudged extends Error {}

const own = (o, k) => Object.prototype.hasOwnProperty.call(o, k);

// Reading a path that is there without text ends the entry as not judged, however it is read.
const guarded = (files) =>
	new Proxy(files, {
		get(all, path) {
			if (own(all, path) && all[path] === null) throw new NotJudged(`${String(path)} is there without text`);
			return all[path];
		},
	});

function tree({ files = {}, sha256 = {}, links = {}, submodules = [] }) {
	return {
		files: guarded(files),
		links,
		submodules,
		// Whether a path has text to read. It does not read it, so it never refuses.
		hasText: (path) => own(files, path) && files[path] !== null,
		// The digest of the bytes, as the runner took it. A check never takes a file's digest from its text.
		digest(path) {
			if (!own(sha256, path)) throw new NotJudged(`${path} has no digest`);
			return sha256[path];
		},
	};
}

// A file's ending, from its own name: a name with no dot after its first letter has none.
const ending = (path) => /[^/](\.[^./]*)$/.exec(path)?.[1] ?? "";

// Whether a file the base lacks may be one it had under another path: the change also takes away a file of the
// same ending. Comparing with nothing would then start anew what the entry guards.
export const maybeMoved = (files, before, path) =>
	own(files, path) && !own(before, path) && Object.keys(before).some((old) => !own(files, old) && ending(old) === ending(path));

// The input as the checks take it: before is the base's files, undefined where there is no merge base.
export function openInput(input) {
	const now = tree(input);
	const base = input.base === undefined ? undefined : tree(input.base);
	return { ...now, entries: input.entries ?? [], base, before: base?.files };
}

// Whether a link leads to a file the tree holds, so that a scan of every file may pass the link over.
export function leadsToFile(of, path) {
	if (!own(of.links, path) || of.links[path].startsWith("/")) return false;
	const to = posix.normalize(posix.join(posix.dirname(path), of.links[path]));
	return own(of.files, to) && !own(of.links, to) && !of.submodules.includes(to);
}

// Files that hold no source whatever their name is read for.
const BINARY = /\.(png|jpe?g|gif|webp|avif|ico|bmp|tiff?|woff2?|ttf|otf|eot|pdf|zip|gz|tgz|br|zst|wasm|mp[34]|webm|ogg)$/i;

// Every tracked path but a submodule, whose content is not the project's and which has no digest.
export const blobs = (of) => Object.keys(of.files).filter((path) => !of.submodules.includes(path));

// The paths a scan of every file reads. A binary file by its name and a link to a tracked file of the same ending
// are passed over, as a submodule is; any other path without text is refused when it is read.
export const scanned = (of) =>
	blobs(of).filter(
		(path) => of.hasText(path) || !(BINARY.test(path) || (leadsToFile(of, path) && posix.extname(path) === posix.extname(of.links[path]))),
	);

// Why the settings at the merge base keep an entry from comparing by the place `key`, or nothing: they can't be
// read, or name a path there that `now` names no more.
export function renamed(had, key, now) {
	if (had === null) return "the settings at the merge base can't be read";
	const flat = (v) => (v === undefined ? [] : typeof v === "string" ? [v] : Object.values(v).flat());
	const named = flat(now);
	const gone = flat(had?.[key]).filter((p) => !named.includes(p));
	return gone.length ? `the settings at the merge base name ${gone.join(" and ")} for ${key}, which they name no more` : undefined;
}

// Whether a file of this entry can be compared with the merge base's: `why` where it can't, `note` where the
// base has nothing to compare with. `had` is the entry's places at the merge base, as the runner hands them
// over: null where the settings there can't be read. `now` is what the place `key` names today.
export function unlike(files, before, had, key, now, path) {
	const why = renamed(had, key, now);
	if (why) return { why };
	if (maybeMoved(files, before, path)) return { why: `${path} is not at the merge base` };
	return Object.hasOwn(before, path) ? {} : { note: `${path} is not at the merge base: nothing to compare with` };
}
