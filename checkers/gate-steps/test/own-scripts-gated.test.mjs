// gates.plants.12: a project's own scripts are linted and tested by its push hook.
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { test } from "node:test";
import { check } from "../check.mjs";

const run = (files) => check({ entries: [{ entry: "own-scripts-gated" }], files });
const green = (files) => assert.deepEqual(run(files), { findings: [], notJudged: [] }, JSON.stringify(files));
const said = { "lints the shell": "lints-shell", "lints the JavaScript": "lints-js", "tests the scripts": "tests", "no push hook": "push" };
const kind = (message) => Object.entries(said).find(([words]) => message.includes(words))?.[1] ?? message;
const red = (files, words) => {
	const done = run(files);
	assert.deepEqual(done.notJudged, [], JSON.stringify(files));
	assert.deepEqual(done.findings.map((f) => kind(f.message)), words, JSON.stringify(done));
};
const open = (files) => {
	const done = run(files);
	assert.deepEqual(done.findings, [], JSON.stringify(files));
	assert.equal(done.notJudged.length, 1, JSON.stringify(done));
};

const sh = "#!/bin/sh\necho ok\n";
const tree = (hook, more = {}) => ({ "tools/leak.sh": sh, "tools/count.mjs": "1\n", "hooks/pre-push": `#!/bin/sh\nset -eu\n${hook}\n`, ...more });
const all = "shellcheck tools/leak.sh\nnode --check tools/count.mjs\nnode --test tools/";

test("a push hook that lints and tests the scripts passes", () => {
	green(tree(all));
	green(tree("shellcheck tools/*.sh && npx eslint tools\nnpx vitest run"));
	green({ "a.go": "package a\n" });
	green({ "test/a.sh": sh, "pairs/b.mjs": "1", "vendor/c.sh": sh });
});

test("a step that is missing is found", () => {
	red(tree("sh tools/leak.sh"), ["lints-shell", "lints-js", "tests"]);
	red(tree("node --check tools/count.mjs\nnode --test"), ["lints-shell"]);
	red(tree("shellcheck tools/leak.sh\nnode --test"), ["lints-js"]);
	red(tree("shellcheck tools/leak.sh\nnode --check tools/count.mjs"), ["tests"]);
	// A Go test runs no JavaScript.
	red(tree("shellcheck tools/leak.sh\nnode --check tools/count.mjs\ngo test ./a"), ["tests"]);
	green({ "tools/leak.sh": sh, "hooks/pre-push": "#!/bin/sh\nshellcheck tools/leak.sh\ngo test ./a\n" });
	green({ "tools/leak.sh": sh, "tools/leak-test.sh": sh, "hooks/pre-push": "#!/bin/sh\nshellcheck tools/leak.sh\nsh tools/leak-test.sh\n" });
});

test("no push hook at all is found, and a workflow or a commit hook is none", () => {
	red({ "a.sh": sh }, ["push"]);
	red({ "a.sh": sh, "hooks/pre-commit": "#!/bin/sh\nshellcheck a.sh\nnode --test\n" }, ["push"]);
	red({ "a.sh": sh, ".github/workflows/c.yml": "jobs:\n  c:\n    steps:\n      - run: shellcheck a.sh && node --test\n" }, ["push"]);
});

test("a hook that hands on to make, task or a package script is followed", () => {
	green(tree("exec make check", { Makefile: `check: lint\n\t@node --test\nlint:\n\tshellcheck tools/leak.sh\n\tnode --check tools/count.mjs\n` }));
	green(tree("task push", { "Taskfile.yml": "tasks:\n  push:\n    cmds:\n      - shellcheck tools/leak.sh\n      - node --check tools/count.mjs\n      - node --test\n" }));
	green(tree("npm run gate", { "package.json": '{"scripts":{"gate":"shellcheck tools/leak.sh && eslint . && node --test"}}' }));
	green({ "a.sh": sh, "lefthook.yml": "pre-push:\n  jobs:\n    - run: shellcheck a.sh\n    - run: node --test\n" });
	red(tree("make check", { Makefile: "check:\n\techo ok\n" }), ["lints-shell", "lints-js", "tests"]);
});

test("what can't be followed is not judged, and never a pass", () => {
	open(tree("make check"));
	open(tree("make check", { Makefile: "other:\n\techo\n" }));
	open(tree("node tools/count.mjs"));
	open(tree("./bin/gate"));
	open(tree("$CHECK"));
	open(tree(`${all.replace("node --test tools/", "node --test tools/ || true")}`));
	open({ "a.sh": sh, ".pre-commit-config.yaml": "repos: []\n" });
});

test("a failure swallowed on the way in stays swallowed", () => {
	const more = { Makefile: "check:\n\tshellcheck tools/leak.sh\n\tnode --check tools/count.mjs\n\tnode --test\n", "tools/check.sh": `#!/bin/sh\n${all}\n`, "package.json": '{"scripts":{"gate":"shellcheck tools/leak.sh && eslint . && node --test"}}' };
	for (const call of ["make check", "sh tools/check.sh", "npm run gate"]) {
		green(tree(call, more));
		open(tree(`${call} || true`, more));
		// Reached first where it cannot stop the push, and then properly.
		green(tree(`${call} || true\n${call}`, more));
	}
	open(tree("make check", { Makefile: "check:\n\t-shellcheck tools/leak.sh\n\t-node --check tools/count.mjs\n\t-node --test\n" }));
});

test("work behind a form that is not read is not judged", () => {
	for (const call of [
		'bash "$ROOT/tools/check.sh"',
		"sh ../shared/check.sh",
		"find . -name '*.sh' -exec shellcheck {} +",
		"docker run --rm lint shellcheck tools/leak.sh",
		"turbo run lint",
		"nx run-many -t lint",
		"turbo run test lint",
		"bun run gate",
		"python3 tools/gate.py",
	]) {
		open(tree(call, { "tools/gate.py": "1\n" }));
	}
	red(tree("command -v shellcheck\ncat tools/leak.sh"), ["lints-shell", "lints-js", "tests"]);
});

test("a tool's config file is no script", () => {
	green({ "eslint.config.mjs": "export default []\n", "a/vite.config.cjs": "1\n", "a.ts": "" });
});

test("a linter asked for its version lints nothing", () => {
	red(tree("shellcheck --version\neslint --version\nnode --test"), ["lints-shell", "lints-js"]);
});

// gragas places .htmlvalidate.mjs, which is no *.config.mjs, and holds it by the row of the lock.
const PLACED = ".gragas/presets/html-validate/.htmlvalidate.mjs";
const LOCK = ".gragas/lock.json";
const placedText = "export default {};\n";
const sum = (text) => createHash("sha256").update(text).digest("hex");
const lockOf = (rows, format = 5) => JSON.stringify({ format, tools: rows.map(([path, text]) => ({ path, digest: `sha256:${sum(text)}` })) });
const held = (files) => check({ entries: [{ entry: "own-scripts-gated" }], files, sha256: Object.fromEntries(Object.entries(files).map(([path, text]) => [path, sum(text)])) });
const project = (more = {}) => ({ [PLACED]: placedText, [LOCK]: lockOf([[PLACED, placedText]]), ...more });
const counted = (files) => assert.deepEqual(held(files).findings.map((f) => kind(f.message)), ["push"], JSON.stringify(files));

test("a file the lock holds, with its bytes, is no script of the project's", () => {
	assert.deepEqual(held(project()), { findings: [], notJudged: [] });
});

test("a script that the lock does not hold, or holds with other bytes, is the project's own", () => {
	counted(project({ ".gragas/presets/html-validate/added.mjs": "1\n" }));
	counted(project({ [PLACED]: `${placedText} ` }));
	counted(project({ "tools/.htmlvalidate.mjs": placedText }));
	// A row outside the presets folder leaves nothing out.
	counted(project({ "tools/a.mjs": "1\n", [LOCK]: lockOf([[PLACED, placedText], ["tools/a.mjs", "1\n"]]) }));
});

test("no lock, a broken one, or one of another form leaves nothing out", () => {
	counted({ [PLACED]: placedText });
	counted(project({ [LOCK]: "{" }));
	counted(project({ [LOCK]: "null" }));
	counted(project({ [LOCK]: lockOf([[PLACED, placedText]], 6) }));
});
