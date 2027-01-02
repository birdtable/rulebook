// Runs every entry over its own pair: the bad side is found, the good side gives nothing.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { existsSync, lstatSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, relative, sep } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { asRunner } from "../../runner-input.mjs";
import { check as checkInput, ENTRIES } from "../check.mjs";

const check = (input) => checkInput(asRunner(input));

const pairs = fileURLToPath(new URL("pairs", import.meta.url));
const OPTIONS = {};
const PLACES = {
	gate: ["gate/**"],
	"gate-exports": ["src/internal/**"], "shared-packages": ["@acme/shared"], "package-families": ["@acme/ui-*"], "module-visibility": ["@acme/shared=private"], "gate-tiers": ["push", "land"], "instruction-limit": "200 bytes",
	"connection-limit": "infra/budget.json#/limit", "connection-users": ["infra/budget.json#/api/concurrency*infra/budget.json#/api/pool"], "session-tests": ["db/*.test.sql"],
	"key-lifetime": "infra/queue.json#/keyLifetime", "return-times": ["infra/queue.json#/deadLetterRetention"], "go-versions": ["1.25", "1.26"],
	"design-system": ["packages/design/package.json"] };

// A release takes no node_modules folder, so a pair keeps those files under installed/.
function read(dir) {
	const files = {};
	if (!existsSync(dir)) return files;
	for (const e of readdirSync(dir, { recursive: true, withFileTypes: true })) {
		if (!e.isFile()) continue;
		const at = join(e.parentPath ?? e.path, e.name);
		files[relative(dir, at).split(sep).join("/").replace(/^installed\//, "node_modules/")] = readFileSync(at, "utf8");
	}
	return files;
}

const MADE = ".gragas/made/manifests/";

// A pair with before/ and after/ is a change against its base.
function run(entry, dir) {
	const before = read(join(dir, "before"));
	const files = existsSync(join(dir, "after")) ? read(join(dir, "after")) : read(dir);
	// For the licence entry, what a pair holds under node_modules/ is what CI made, not a tracked file.
	const made = {};
	if (entry === "ts-type-safety-8-types") {
		const installed = Object.keys(files).filter((path) => path.startsWith("node_modules/"));
		// The pair holds them as installed, and the step of CI copies them to the made folder.
		made.installed = { path: MADE, files: installed.map((path) => ({ path: path.replace("node_modules/", MADE), text: files[path] })) };
		for (const path of installed) delete files[path];
	}
	if (entry === "supply-licences-5") {
		const installed = Object.keys(files).filter((path) => path.startsWith("node_modules/"));
		made["shared-modules"] = { path: "node_modules/", files: installed.map((path) => ({ path, text: files[path] })) };
		for (const path of installed) delete files[path];
	}
	return check({ entries: [{ entry, options: OPTIONS[entry], places: PLACES, made }], files, before });
}

for (const entry of Object.keys(ENTRIES)) {
	test(`${entry} over its pair`, () => {
		assert.deepEqual(run(entry, join(pairs, entry, "good")), { findings: [], notJudged: [] });
		const bad = run(entry, join(pairs, entry, "bad"));
		assert.ok(bad.findings.length, JSON.stringify(bad));
		assert.deepEqual(bad.notJudged, []);
		for (const f of bad.findings) assert.deepEqual([f.entry, f.line > 0, f.message !== "", f.path !== ""], [entry, true, true, true]);
	});
}

// An entry with nothing to read says so: it never passes without having judged.
for (const entry of Object.keys(ENTRIES)) {
	test(`${entry} over an empty project`, () => {
		const got = check({ entries: [{ entry, options: OPTIONS[entry], places: PLACES }], files: {}, before: {} });
		assert.deepEqual(got.findings, []);
		assert.deepEqual(got.notJudged.map((n) => n.entry), [entry]);
	});
}

test("ts-compiler-2 with no merge base", () => {
	const got = check({ entries: [{ entry: "ts-compiler-2" }], files: {} });
	assert.deepEqual(got.notJudged, [{ entry: "ts-compiler-2", reason: "there is no merge base" }]);
});

test("supply-bumps-5: a manifest with no text is not judged", () => {
	const got = check({ entries: [{ entry: "supply-bumps-5", places: PLACES }], files: { "package.json": null } });
	assert.deepEqual(got, { findings: [], notJudged: [{ entry: "supply-bumps-5", reason: "package.json is there without text" }] });
});

test("supply-bumps-5: a catalogue word is not judged, and another package's caret is not asked", () => {
	const files = { "package.json": '{"dependencies":{"@acme/shared":"catalog:","left":"^0.1.0"}}' };
	const got = check({ entries: [{ entry: "supply-bumps-5", places: PLACES }], files });
	assert.deepEqual([got.findings, got.notJudged.length], [[], 1]);
});

test("ts-lint-config-9-peer: a lock file of another version, or with no text, is not judged", () => {
	const manifest = '{"devDependencies":{"@vitest/eslint-plugin":"1.6.28"}}';
	for (const lock of [null, "lockfileVersion: '6.0'\n"]) {
		const got = check({ entries: [{ entry: "ts-lint-config-9-peer" }], files: { "package.json": manifest, "pnpm-lock.yaml": lock } });
		assert.deepEqual([got.findings, got.notJudged.length], [[], 1]);
	}
});

test("supply-age-5: no merge base, or a file with no text, is not judged", () => {
	const cases = [
		["supply-age-5-together", { "pnpm-lock.yaml": "lockfileVersion: '9.0'\n" }],
		["supply-age-5-pins", { "pnpm-lock.yaml": null }],
		["supply-age-5-age", { "pnpm-workspace.yaml": null }],
	];
	for (const [entry, files] of cases) {
		const got = check({ entries: [{ entry, places: PLACES }], files });
		assert.deepEqual([got.findings, got.notJudged.length], [[], 1]);
	}
});

test("supply-licences-5: a go.mod requirement is asked, and a copy the run did not make is not judged", () => {
	const places = { "shared-packages": ["example.test/shared"], "module-visibility": [] };
	const files = { "go.mod": "module example.test/app\n\nrequire (\n\texample.test/shared v0.4.0\n)\n" };
	const got = check({ entries: [{ entry: "supply-licences-5", places }], files });
	assert.deepEqual([got.findings.map((f) => f.line), got.notJudged.length], [[4], 1]);
});

test("gates-command-15: with no gate-tiers, the tiers and the full list are not judged", () => {
	for (const entry of ["gates-command-15-tier", "gates-command-15-list"]) {
		for (const places of [{}, { "gate-tiers": [] }]) {
			const got = check({ entries: [{ entry, places }], files: read(join(pairs, entry, "bad")) });
			assert.deepEqual(got, { findings: [], notJudged: [{ entry, reason: "the place gate-tiers names no task" }] });
		}
	}
});

test("gates-command-15: with tiers the task file does not declare, the tiers and the full list are not judged", () => {
	for (const entry of ["gates-command-15-tier", "gates-command-15-list"]) {
		for (const kind of ["bad", "good"]) {
			const got = check({ entries: [{ entry, places: { "gate-tiers": ["no-such-task"] } }], files: read(join(pairs, entry, kind)) });
			assert.deepEqual(got, { findings: [], notJudged: [{ entry, reason: "Taskfile.yml declares no task of the tiers" }] }, `${entry} ${kind}`);
		}
	}
});

test("gates-command-15: a task file with no text, or with an anchor, is not judged", () => {
	for (const text of [null, "tasks:\n  a:\n    <<: *shared\n"]) {
		const got = check({ entries: [{ entry: "gates-command-15-once" }], files: { "Taskfile.yml": text } });
		assert.deepEqual([got.findings, got.notJudged.length], [[], 1]);
	}
});

test("agents-instructions-1: no stated limit, or a file with no text, is not judged", () => {
	for (const [places, files] of [[{}, { "AGENTS.md": "x" }], [PLACES, { "AGENTS.md": null }]]) {
		const got = check({ entries: [{ entry: "agents-instructions-1-size", places }], files });
		assert.deepEqual([got.findings, got.notJudged.length], [[], 1]);
	}
});

test("the words a place takes, without # * and =, say the same", () => {
	const limit = { "infra/budget.json": '{"limit":100,"api":{"concurrency":20,"pool":10}}' };
	const places = { "connection-limit": "infra/budget.json:/limit", "connection-users": ["infra/budget.json:/api/concurrency@infra/budget.json:/api/pool"] };
	const got = check({ entries: [{ entry: "postgres-client-3-budget", places }], files: limit });
	assert.deepEqual([got.findings.length, got.notJudged], [1, []]);
	const shared = { "package.json": '{"dependencies":{"@acme/shared":"0.4.0"}}' };
	const listed = { "shared-packages": ["@acme/shared"], "module-visibility": ["@acme/shared:private"] };
	const made = { "shared-modules": { path: "node_modules/", files: [{ path: "node_modules/@acme/shared/LICENSE", text: "x" }] } };
	assert.deepEqual(check({ entries: [{ entry: "supply-licences-5", places: listed, made }], files: shared }), { findings: [], notJudged: [] });
});

test("a path with a scope folder is not cut at its @", () => {
	const files = { "packages/@acme/api/budget.json": '{"concurrency":20}', "infra/db.json": '{"limit":100,"pool":10}' };
	const keyed = { "s.json": '{"@acme":{"concurrency":20},"pool":10}', "infra/db.json": '{"limit":100}' };
	const at = { "connection-limit": "infra/db.json#/limit", "connection-users": ["s.json#/@acme/concurrency*s.json#/pool"] };
	assert.equal(check({ entries: [{ entry: "postgres-client-3-budget", places: at }], files: keyed }).findings.length, 1);
	assert.equal(check({ entries: [{ entry: "postgres-client-3-budget", places: { ...at, "connection-users": ["s.json#/@acme/concurrency@infra/pool.json#/pool"] } }], files: { ...keyed, "infra/pool.json": '{"pool":10}' } }).findings.length, 1);
	for (const users of ["packages/@acme/api/budget.json#/concurrency*infra/db.json#/pool", "packages/@acme/api/budget.json:/concurrency@infra/db.json:/pool"]) {
		const places = { "connection-limit": "infra/db.json#/limit", "connection-users": [users] };
		const got = check({ entries: [{ entry: "postgres-client-3-budget", places }], files });
		assert.deepEqual([got.findings.length, got.notJudged], [1, []], users);
	}
});

test("places that are not filled, or a number nobody states, leave the entry not judged", () => {
	for (const entry of ["postgres-client-3-budget", "service-consumers-2"]) {
		for (const places of [{}, PLACES]) {
			const got = check({ entries: [{ entry, places }], files: { "infra/budget.json": "{}", "infra/queue.json": null } });
			assert.deepEqual([got.findings, got.notJudged.length], [[], 1], entry);
		}
	}
});

const one = (entry, files, more = {}) => check({ entries: [{ entry, places: PLACES }], files, ...more });

test("a generator whose check task is its own name with check after it passes", () => {
	const got = one("gates-command-15-check", { "Taskfile.yml": "tasks:\n  gen:api:\n    cmds: [x]\n  gen:api:check:\n    cmds: [x]\n  gen:\n    cmds: [x]\n  gen:check:\n    cmds: [x]\n" });
	assert.deepEqual(got, { findings: [], notJudged: [] });
});

test("a cited rule that is not there is found beside a picture and a linked instruction file", () => {
	const files = { "AGENTS.md": "1. one\n", "CLAUDE.md": null, "logo.png": null, "a.js": "// AGENTS.md rule 9\n" };
	const links = { "CLAUDE.md": "AGENTS.md" };
	const cited = one("agents-instructions-1-cited", files, { links });
	assert.deepEqual([cited.findings.map((f) => f.path), cited.notJudged], [["a.js"], []]);
	assert.deepEqual(one("agents-instructions-1-size", files, { links }), { findings: [], notJudged: [] });
});

test("a form of a task call that is not read leaves the file not judged, never a finding", () => {
	const lint = "  lint:\n    cmds: [x]\n";
	for (const push of [
		"  push:\n    deps: [\n      lint ]\n",
		"  push: {deps: [lint]}\n",
		"  push:\n    cmds:\n      - task lint other\n",
		"  push:\n    cmds:\n      - task --silent lint\n",
		"  push:\n    cmds:\n      - echo && task lint\n",
		"  push:\n    cmds: [task lint]\n",
		"  push:\n    deps: [l]\n  other:\n    aliases: [l]\n",
	]) {
		const got = one("gates-command-15-tier", { "Taskfile.yml": `tasks:\n${push}${lint}` });
		assert.deepEqual([got.findings, got.notJudged.length], [[], 1], push);
	}
});

test("a family member held as a peer by a range is not found", () => {
	const got = one("supply-age-5-pins", { "package.json": '{"peerDependencies":{"@acme/ui-x":"^1.0.0"}}', "pnpm-lock.yaml": "lockfileVersion: '9.0'\n" });
	assert.deepEqual(got, { findings: [], notJudged: [] });
});

test("a task a reached task may run is not found, and one that nothing names still is", () => {
	for (const [name, push] of [
		["lint", "    cmds:\n      - CI=1 task lint\n"],
		["lint", "    cmds:\n      - defer: task lint\n"],
		["lint", "    cmds:\n      - if ! task lint; then exit 1; fi\n"],
		["lint", "    cmds:\n      - echo $(task lint)\n"],
		["lint", "    deps:\n      - task: a\n        vars: {X: 1}\n      - lint\n  a:\n    cmds: [x]\n"],
		["build:*", "    cmds:\n      - task: build:api\n"],
	]) {
		const got = one("gates-command-15-tier", { "Taskfile.yml": `tasks:\n  push:\n${push}  ${name}:\n    cmds: [x]\n` });
		assert.deepEqual([got.findings, got.notJudged.length], [[], 1], push);
	}
	const got = one("gates-command-15-tier", { "Taskfile.yml": "tasks:\n  push:\n    deps: [gen:api:check]\n  gen:api:\n    cmds: [x]\n  gen:api:check:\n    cmds:\n      - go test ./...\n  test:\n    cmds: [x]\n" });
	assert.deepEqual([got.findings.map((f) => f.line), got.notJudged], [[4, 9], []]);
});

const lockOf = (importers) => `lockfileVersion: '9.0'\nimporters:\n${importers}`;

test("supply-install-8: a peer is asked in neither direction, and a comment imports nothing", () => {
	const files = { "package.json": '{"peerDependencies":{"a":"^1.0.0"},"devDependencies":{"b":"1.0.0"}}', "packages/x/package.json": "{}",
		"packages/x/src/i.ts": '// import b from "b"\nimport c from "b-other";\n',
		"pnpm-lock.yaml": lockOf("  .:\n    devDependencies:\n      b:\n        specifier: 1.0.0\n        version: 1.0.0\n  packages/x: {}\n") };
	for (const entry of ["supply-install-8-lock", "supply-install-8-root"]) assert.deepEqual(one(entry, files), { findings: [], notJudged: [] }, entry);
});

test("supply-install-8-lock: the lock file is held to the manifest too, and a project with no manifest is not judged", () => {
	const listed = lockOf("  .:\n    dependencies:\n      b:\n        specifier: 1.0.0\n        version: 1.0.0\n");
	const got = one("supply-install-8-lock", { "package.json": "{}", "pnpm-lock.yaml": listed });
	assert.deepEqual([got.findings.map((f) => f.path), got.notJudged], [["pnpm-lock.yaml"], []]);
	const gone = one("supply-install-8-lock", { "package.json": "{}", "pnpm-lock.yaml": lockOf("  .: {}\n  packages/y: {}\n") });
	assert.deepEqual([gone.findings, gone.notJudged.length], [[], 1]);
});

test("supply-install-9-versions: a link beside a version is one version, and a lock file with no project is not judged", () => {
	const b = (version) => `    dependencies:\n      b:\n        specifier: x\n        version: ${version}\n`;
	const linked = one("supply-install-9-versions", { "pnpm-lock.yaml": lockOf(`  .:\n${b("1.0.0")}  packages/x:\n${b("link:../b")}`) });
	assert.deepEqual(linked, { findings: [], notJudged: [] });
	const bare = one("supply-install-9-versions", { "pnpm-lock.yaml": "lockfileVersion: '9.0'\n" });
	assert.deepEqual([bare.findings, bare.notJudged.length], [[], 1]);
});

test("web-parts-16: icons are no kit, and a kit with no design-system place is not judged", () => {
	const icons = one("web-parts-16-manifest", { "package.json": '{"dependencies":{"@radix-ui/react-icons":"1.0.0"}}' });
	assert.deepEqual(icons, { findings: [], notJudged: [] });
	const got = check({ entries: [{ entry: "web-parts-16-manifest" }], files: { "package.json": '{"dependencies":{"vaul":"1.0.0"}}' } });
	assert.deepEqual([got.findings, got.notJudged.length], [[], 1]);
});

const why = (entry, files, before, places) => check({ entries: [{ entry, places: { ...PLACES, ...places } }], files, before }).notJudged.map((n) => n.reason).join("; ");

test("ts-compiler-2: a compiler file the base does not hold is named", () => {
	const files = { "tsconfig.json": "{}", "tsconfig.new.json": "{}" };
	assert.match(why("ts-compiler-2", files, { "tsconfig.json": "{}" }), /tsconfig\.new\.json is not at the merge base/);
});

test("supply-age-5-pins: with no package.json the pins are not judged", () => {
	assert.match(why("supply-age-5-pins", { "pnpm-lock.yaml": "lockfileVersion: '9.0'\n" }), /no package\.json/);
});

test("supply-licences-5: with no manifest nothing is required or judged", () => {
	const got = check({ entries: [{ entry: "supply-licences-5", places: PLACES, made: { "shared-modules": { path: "node_modules/", files: [] } } }], files: {} });
	assert.match(got.notJudged.map((n) => n.reason).join("; "), /no package\.json or go\.mod/);
});

test("web-parts-16-manifest: an empty list of kits is not judged", () => {
	const got = check({ entries: [{ entry: "web-parts-16-manifest", options: { "ui-kits": [] }, places: PLACES }], files: { "package.json": "{}" } });
	assert.equal(got.notJudged.length, 1);
});

test("supply-install-11-version: a node range that is no text is named", () => {
	const files = { "package.json": '{"engines":{"node":18}}', "go.mod": "go 1.25\n" };
	assert.match(why("supply-install-11-version", files), /engines\.node is not a text/);
});

test("a family and a shared package that nothing holds are named, a one-line flag is read, a package of no project is named", () => {
	const lock = "lockfileVersion: '9.0'\nimporters:\n  .: {}\n";
	const got = check({
		entries: [
			{ entry: "supply-age-5-pins", places: { "package-families": ["gone*"] } },
			{ entry: "supply-licences-5", places: { "shared-packages": ["@x/gone"], "module-visibility": [] } },
			{ entry: "supply-install-8-lock" },
			{ entry: "ts-compiler-4" },
		],
		files: { "package.json": "{}", "pnpm-lock.yaml": lock, "other/package.json": "{}", "tsconfig.json": '{"compilerOptions": {"strict": false}}' },
		made: {},
	});
	const reasons = got.notJudged.map((n) => n.reason).join("; ");
	for (const want of ["the family gone*", "the shared package @x/gone", "other/package.json is in no project"]) assert.ok(reasons.includes(want), reasons);
	assert.ok(got.findings.some((f) => f.message.startsWith("strict is off")), JSON.stringify(got.findings));
});

test("a url in a line hides no flag, and one reason beside two flags is named", () => {
	const run = (text) => check({ entries: [{ entry: "ts-compiler-4" }], files: { "tsconfig.json": text }, made: {} });
	const url = run('{"$schema":"https://json.schemastore.org/tsconfig","compilerOptions":{"strict":false}}');
	assert.ok(url.findings.some((f) => f.message.startsWith("strict is off")), JSON.stringify(url));
	const two = run('{"compilerOptions": {"strict": false, "noImplicitAny": false}} // off: a reason');
	assert.ok(two.notJudged.some((n) => n.reason.includes("several flags")), JSON.stringify(two));
});

test("ts-lint-config-2-pruned: the flag that passes unpruned entries is refused where a command stands", () => {
	const got = (files) => run1("ts-lint-config-2-pruned", files).findings.map((f) => `${f.path}:${f.line}`);
	assert.deepEqual(got({ "package.json": '{"scripts":{"lint":"eslint --pass-on-unpruned-suppressions ."}}' }), ["package.json:1"]);
	assert.deepEqual(got({ ".github/workflows/ci.yml": "steps:\n  - run: |\n      eslint . \\\n        --pass-on-unpruned-suppressions\n" }), [".github/workflows/ci.yml:3"]);
	assert.deepEqual(got({ Makefile: "# never --pass-on-unpruned-suppressions\nlint:\n\teslint --prune-suppressions .\n" }), []);
});

test("ts-lint-config-3-cache: typed linting is read past globs, and only where it is on", () => {
	const got = (config, line = "eslint --cache .") => run1("ts-lint-config-3-cache", { "eslint.config.mjs": config, Makefile: `lint:\n\t${line}\n` }).findings.length;
	assert.equal(got('export default [{ files: ["**/*.ts"], languageOptions: { parserOptions: { projectService: true } } }, { files: ["**/*.js"] }];'), 1);
	assert.equal(got('export default [{ languageOptions: { parserOptions: { ecmaFeatures: { jsx: true }, project: "./tsconfig.json" } } }];'), 1);
	for (const off of ["parserOptions: { project: false }", "projectService: false", 'settings: { typescript: { project: "tsconfig.json" } }', "...tseslint.configs.disableTypeChecked", "// projectService: true"]) assert.equal(got(`export default [{\n${off}\n}];`), 0, off);
	const typed = "export default [...tseslint.configs.strictTypeChecked];";
	assert.equal(got(typed, "eslint --cache=false ."), 0);
	assert.equal(got(typed, "eslint . \\\n\t\t--cache"), 1);
});

test("ts-packages-1-exports: a site is no library, and a null target closes a subpath", () => {
	const got = (held) => run1("ts-packages-1-exports", { "package.json": JSON.stringify({ name: "kit", version: "1.0.0", ...held }) }).findings.length;
	assert.equal(got({}), 0);
	assert.equal(got({ main: "index.js" }), 1);
	assert.equal(got({ exports: { "./a": "./a.js", "./internal/*": null } }), 0);
});

test("react-performance-2-splitting: the setting is read inside the plugin's own call", () => {
	const got = (config) => run1("react-performance-2-splitting", { "vite.config.ts": config });
	assert.equal(got("plugins: [tanstackRouter({ autoCodeSplitting: true }), react()]").findings.length, 0);
	assert.equal(got("plugins: [tanstackRouter({ target: 'react' }), other({ autoCodeSplitting: true })]").findings.length, 1);
	assert.equal(got("plugins: [TanStackRouterVite({ /* autoCodeSplitting: true */ })]").findings.length, 1);
	assert.equal(got("plugins: [react()]").notJudged.length, 1);
});

function run1(entry, files) {
	return check({ entries: [{ entry }], files });
}

test("a finding names the line it is on, after continued lines too", () => {
	const got = check({ entries: [{ entry: "agents-instructions-1-cited" }], files: { "AGENTS.md": "1. one\n", "run.sh": "a \\\n\tb\n# AGENTS.md rule 9\n" } });
	assert.deepEqual(got.findings.map((f) => f.line), [3]);
});

test("a family is named by a prefix or by names joined by a colon", () => {
	const lock = "lockfileVersion: '9.0'\n\npackages:\n\n  '@acme/ui-core@1.2.0':\n\n  '@acme/ui-kit@1.2.0':\n";
	const files = { "pnpm-lock.yaml": lock, "package.json": JSON.stringify({ dependencies: { "@acme/ui-core": "^1.2.0", "@acme/ui-kit": "1.2.0" } }) };
	for (const word of ["@acme/ui-", "@acme/", "@acme/ui-core:@acme/ui-kit"]) {
		const got = check({ entries: [{ entry: "supply-age-5-pins", places: { "package-families": [word] } }], files });
		assert.equal(got.findings.length, 1, word);
	}
});

test("tests-isolation-3-once: a Go package is one place, and an import of types alone starts nothing", () => {
	const go = 'package db\n\nimport (\n\t"github.com/testcontainers/testcontainers-go/modules/postgres"\n)\n';
	assert.deepEqual(run1("tests-isolation-3-once", { "testdb/a.go": go, "testdb/b.go": go }).findings, []);
	assert.equal(run1("tests-isolation-3-once", { "testdb/a.go": go, "orders/b_test.go": go }).findings.length, 2);
	const helper = 'import { GenericContainer } from "testcontainers";\n';
	assert.deepEqual(run1("tests-isolation-3-once", { "h.ts": helper, "a.test.ts": 'import type { StartedTestContainer } from "testcontainers";\n' }).findings, []);
	assert.deepEqual(run1("tests-isolation-3-once", { "h.ts": helper, "a.test.ts": '// import { GenericContainer } from "testcontainers";\n' }).findings, []);
	assert.equal(run1("tests-isolation-3-once", { "h.py": "from testcontainers.postgres import PostgresContainer\n", "test_a.py": "import testcontainers\n" }).findings.length, 2);
	assert.equal(run1("tests-isolation-3-once", { "h.ts": helper, "a.test.ts": 'const t = await import("@testcontainers/redis");\n' }).findings.length, 2);
});

test("service-outbox-1: one folder may hold several importers, and a name that only begins the same is another", () => {
	const bus = 'import { Kafka } from "kafkajs";\n';
	assert.deepEqual(run1("service-outbox-1", { "src/outbox/a.ts": bus, "src/outbox/b.ts": bus, "src/x.ts": 'import x from "nats-hemera";\n' }).findings, []);
	const go = 'package x\n\nimport sns "github.com/aws/aws-sdk-go-v2/service/sns"\n';
	assert.deepEqual(run1("service-outbox-1", { "outbox/a.go": go, "orders/b.go": go }).findings.map((f) => f.line), [3, 3]);
});

test("web-parts-18: each stack's check is looked for where a command stands", () => {
	const got = (files) => run1("web-parts-18", files).findings.map((f) => f.path);
	assert.deepEqual(got({ "a.astro": "", "b.tsx": "", "Makefile": "check:\n\tastro check\n" }), []);
	assert.deepEqual(got({ "b.tsx": "", "Makefile": "check:\n\ttsc -b\n" }), []);
	assert.deepEqual(got({ "b.tsx": "", "package.json": '{"devDependencies":{"tsc-alias":"1.0.0"}}' }), ["b.tsx"]);
	assert.deepEqual(got({ "a.astro": "", "Makefile": "# astro check\n" }), ["a.astro"]);
	assert.deepEqual(got({ "b.tsx": "", "package.json": '{"devDependencies":{"vue-tsc":"2.0.0"}}' }), ["b.tsx"]);
});

test("gates-own-rules-6-imports: a package's subpath is reached only when the gate exports declare it", () => {
	const files = {
		"packages/core/package.json": '{ "name": "@acme/core" }\n',
		"gate/check.mjs": [
			'import "@acme/core/internal/facts";',
			'import "@acme/core/reports";',
			'import "@acme/core/internal/other";',
			'import "@acme/core/internal-anything";',
			'import "@acme/core";',
		].join("\n"),
	};
	const places = { gate: ["gate/**"], "gate-exports": ["packages/core/internal/facts.ts", "@acme/core/reports"] };
	const got = check({ entries: [{ entry: "gates-own-rules-6-imports", places }], files });
	assert.deepEqual(got.findings.map((f) => f.line), [3, 4, 5]);
});

// An npm install holds links: to a package kept as a folder, and from .bin to its program. The README's step makes
// the plain copies the check reads, and the made folder then holds no link.
test("the step of the README over a real install", (t) => {
	const dir = mkdtempSync(join(tmpdir(), "installed-"));
	t.after(() => rmSync(dir, { recursive: true, force: true }));
	const put = (path, text) => {
		mkdirSync(dirname(join(dir, path)), { recursive: true });
		writeFileSync(join(dir, path), text);
	};
	put("typed/package.json", '{"name":"typed","version":"1.0.0","types":"index.d.ts","bin":"cli.js"}');
	put("typed/cli.js", "#!/usr/bin/env node\n");
	put("untyped/package.json", '{"name":"@scope/untyped","version":"1.0.0","main":"index.js"}');
	put("untyped/index.js", "");
	put("app/package.json", '{"name":"app","version":"1.0.0","dependencies":{"typed":"file:../typed","@scope/untyped":"file:../untyped"}}');
	const app = join(dir, "app");
	execFileSync("npm", ["install", "--offline", "--ignore-scripts", "--no-audit", "--no-fund"], { cwd: app, env: { PATH: process.env.PATH, HOME: dir }, stdio: "pipe" });
	assert.ok(lstatSync(join(app, "node_modules/typed")).isSymbolicLink() && lstatSync(join(app, "node_modules/.bin/typed")).isSymbolicLink());
	const step = /^```sh\n(.*?)^```$/ms.exec(readFileSync(new URL("../README.md", import.meta.url), "utf8"))[1];
	execFileSync("sh", ["-eu", "-c", step], { cwd: app, stdio: "pipe" });
	const files = readdirSync(join(app, MADE), { recursive: true, withFileTypes: true }).filter((e) => !e.isDirectory());
	assert.ok(files.every((e) => e.isFile()));
	const made = { installed: { path: MADE, files: files.map((e) => ({ path: relative(app, join(e.parentPath, e.name)), text: readFileSync(join(e.parentPath, e.name), "utf8") })) } };
	const got = check({ entries: [{ entry: "ts-type-safety-8-types", places: PLACES, made }], files: { "package.json": readFileSync(join(app, "package.json"), "utf8") }, before: { "package.json": "{}" } });
	assert.deepEqual(got.notJudged, []);
	assert.deepEqual(got.findings.map((f) => f.message), ["ts.type-safety.8: @scope/untyped ships no types and the lock holds no types package for it"]);
});
