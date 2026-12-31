// supply.intake.7 and supply.intake.10: what the platform already does is banned, and what only tests take
// does not ship.
import { filled, required, taken, unread } from "./shared.mjs";

// The packages the platform replaces, each with what replaces it.
export const DEFAULTS = {
	replaced: {
		"abort-controller": "AbortController",
		"left-pad": "String.prototype.padStart",
		mkdirp: "fs.mkdir with recursive",
		"node-fetch": "fetch",
		"object-assign": "Object.assign",
		rimraf: "fs.rm with recursive",
		"github.com/pkg/errors": "the errors package and %w",
		"github.com/hashicorp/go-multierror": "errors.Join",
		"github.com/mitchellh/go-homedir": "os.UserHomeDir",
		"golang.org/x/xerrors": "the errors package and %w",
	},
};

const PARTS = ["dependencies", "devDependencies", "optionalDependencies", "peerDependencies"];

export function replacedByPlatform(x) {
	const replaced = x.set.replaced;
	if (replaced === null || typeof replaced !== "object" || Array.isArray(replaced)) unread("replaced is not a map of packages");
	const bans = x.set["banned-libraries"];
	let banned;
	for (const path of taken(x, "manifests")) {
		for (const one of required(x, path, PARTS)) {
			if (!Object.hasOwn(replaced, one.name)) continue;
			banned ??= new Set(x.rows(bans, "banned").flatMap((row) => [row.name, ...(Array.isArray(row.family) ? row.family : [])]));
			if (!banned.has(one.name)) x.at(path, one.line, `${one.name} does what ${replaced[one.name]} does and is not on the ban list ${bans}`);
		}
	}
}

// The modules a build list names: a JSON list of names, or one name a line, as `go list -deps` writes.
function built(made) {
	let names;
	if (made.text.trimStart().startsWith("[")) {
		try {
			names = JSON.parse(made.text);
		} catch {
			unread(`${made.path} is not JSON`);
		}
		if (!names.every(filled)) unread(`${made.path} is not a list of names`);
	} else names = made.text.split("\n").map((line) => line.trim()).filter(Boolean);
	if (names.some((name) => /\s/.test(name))) unread(`${made.path} holds a line that is not one name`);
	// A bundler names a file of a package by its folder under node_modules.
	return names.map((name) => /.*(?:^|\/)node_modules\/((?:@[^/]+\/)?[^/]+)/.exec(name)?.[1] ?? name);
}

export function testOnlyShipped(x) {
	const path = x.set["test-only"];
	x.moved("test-only");
	const marked = x.rows(path, "test_only");
	const made = x.set.made["build-list"];
	if (typeof made?.text !== "string") unread("the job made no list of the non-test build");
	const names = x.some(built(made), made.path);
	for (const row of marked) {
		if (!filled(row.name)) {
			x.at(path, 1, "a row of the test-only list names no module");
			continue;
		}
		const found = names.find((name) => name === row.name || name.startsWith(`${row.name}/`));
		if (found) x.at(path, x.line(path, row.name), `${row.name} is test-only and the non-test build holds ${found}`);
	}
}
