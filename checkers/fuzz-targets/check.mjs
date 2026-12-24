// The rulebook's check that each listed parser package has a fuzz target with its seeds checked in.
// check(input) reads nothing but input: the runner reads the files.
import { NotJudged, openInput } from "./input.mjs";

// A fuzz target as `go test` takes it, at the start of its line: a commented one is none.
const TARGET = /^func (Fuzz(?![a-z])\w*)\(\w+ \*testing\.F\)/gm;

const folderOf = (path) => path.slice(0, path.lastIndexOf("/") + 1);

export const ENTRIES = {
	"tests-generated-1": (files, places, at) => {
		const listed = [places.parsers ?? []].flat();
		if (!listed.length) throw new NotJudged("the place parsers is not filled");
		for (const name of listed) {
			const folder = name === "." ? "" : `${name.replace(/\/+$/, "")}/`;
			const sources = Object.keys(files).filter((p) => p.endsWith(".go") && folderOf(p) === folder).sort();
			if (!sources.length) throw new NotJudged(`the listed package ${name} holds no Go file`);
			const tests = sources.filter((p) => p.endsWith("_test.go"));
			const targets = tests.flatMap((p) => [...files[p].matchAll(TARGET)].map((m) => ({ path: p, name: m[1], line: files[p].slice(0, m.index).split("\n").length })));
			if (!targets.length) {
				at(tests[0] ?? sources[0], 1, `the parser package ${name} has no fuzz target (func FuzzXxx(f *testing.F))`);
			} else if (!targets.some((t) => Object.keys(files).some((p) => p.startsWith(`${folder}testdata/fuzz/${t.name}/`)))) {
				const t = targets[0];
				at(t.path, t.line, `${t.name} has no seed checked in under ${folder}testdata/fuzz/${t.name}/; a seed given only by f.Add does not count`);
			}
		}
	},
};

/**
 * input: {entries: [{entry, places?}], files: {path: text}}.
 * Returns {findings: [{entry, path, line, message}], notJudged: [{entry, reason}]}.
 */
export function check(input) {
	input = openInput(input);
	const findings = [];
	const notJudged = [];
	for (const { entry, places } of input.entries) {
		const found = [];
		try {
			if (!Object.hasOwn(ENTRIES, entry)) throw new NotJudged("this checker has no such entry");
			ENTRIES[entry](input.files, places ?? {}, (path, line, message) => found.push({ entry, path, line, message }));
			findings.push(...found);
		} catch (e) {
			notJudged.push({ entry, reason: e instanceof NotJudged ? e.message : `the files are not of the expected shape: ${e.message}` });
		}
	}
	return { findings, notJudged };
}
