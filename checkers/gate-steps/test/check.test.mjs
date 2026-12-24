// Each entry over made-up trees: the good one gives nothing, the bad one is found,
// and what cannot be read is notJudged.
import assert from "node:assert/strict";
import { test } from "node:test";
import { check } from "../check.mjs";

const run = (entry, files) => check({ entries: [{ entry }], files });
const green = (entry, files) => assert.deepEqual(run(entry, files), { findings: [], notJudged: [] }, JSON.stringify(files));
const red = (entry, files, path) => {
	const done = run(entry, files);
	assert.deepEqual(done.notJudged, [], JSON.stringify(files));
	assert.deepEqual(done.findings.map((f) => f.path), [path], JSON.stringify(files));
};
const open = (entry, files) => {
	const done = run(entry, files);
	assert.deepEqual(done.findings, [], JSON.stringify(files));
	assert.equal(done.notJudged.length, 1, JSON.stringify(files));
};

const script = "#!/usr/bin/env bash\necho ok\n";
const hook = (command) => `pre-push:\n  jobs:\n    - name: lint\n      run: ${command}\n`;

test("shell scripts are linted", () => {
	const tree = (command, more = {}) => ({ "scripts/a.sh": script, "lefthook.yml": hook(command), ...more });
	green("shell-linted", tree("shellcheck -x scripts/*.sh"));
	green("shell-linted", tree("shellcheck -e SC2086 ./scripts/a.sh"));
	green("shell-linted", { "a.go": "package a\n" });
	green("shell-linted", tree("shellcheck scripts/a.sh", { "testdata/bad.sh": script, "vendor/x/b.sh": script }));
	red("shell-linted", tree("echo ok"), "scripts/a.sh");
	red("shell-linted", tree("shellcheck scripts/a.sh", { "bin/run": "#!/bin/sh\n" }), "bin/run");
	red("shell-linted", tree("actionlint -shellcheck="), "scripts/a.sh");
	red("shell-linted", tree("echo ok", { "scripts/b.txt": "# shellcheck disable=SC2086\n" }), "scripts/a.sh");
});

test("a shellcheck step the check cannot read is neither red nor green", () => {
	const tree = (command, more = {}) => ({ "scripts/a.sh": script, "lefthook.yml": hook(command), ...more });
	for (const command of [
		"git grep -lE '^#!.*sh' | xargs shellcheck",
		"find . -name '*.sh' -exec shellcheck {} +",
		"shellcheck $(git ls-files '*.sh')",
		"shellcheck {staged_files}",
		'shellcheck "$FILES"',
		"cd scripts && shellcheck a.sh",
		"bash tools/missing.sh",
	]) {
		open("shell-linted", tree(command));
	}
	open("shell-linted", tree("echo ok", { Makefile: "lint:\n\tshellcheck scripts/a.sh\n" }));
	open("shell-linted", tree("echo ok", { ".github/workflows/c.yml": "jobs:\n  c:\n    steps:\n      - uses: made-up/action-shellcheck@v1\n" }));
	open("shell-linted", {});
});

test("a script the gate calls is read", () => {
	const files = { "scripts/a.sh": script, "gate.sh": "#!/bin/sh\nshellcheck gate.sh scripts/a.sh\n", "lefthook.yml": hook("./gate.sh") };
	green("shell-linted", files);
});

test("line ends are fixed for every path", () => {
	const tree = (attributes) => ({ ".gitattributes": attributes, "a.txt": "a\n" });
	for (const good of ["* text=auto eol=lf\n", "* eol=lf\n", "* eol=crlf\n", "* -text\n", "* eol=lf\n* text=auto\n"]) green("line-ends", tree(good));
	for (const bad of ["* text=auto\n", "*.sh eol=lf\n", "* -text\n* text=auto\n", "* eol=lf\n* !eol\n"]) red("line-ends", tree(bad), ".gitattributes");
	red("line-ends", { "a.txt": "a\n" }, ".gitattributes");
});

test("module sums are verified", () => {
	const tree = (command) => ({ "go.mod": "module example.com/m\n", "lefthook.yml": hook(command) });
	green("module-sums", tree("go mod verify"));
	green("module-sums", tree("go -C tools mod verify"));
	green("module-sums", { "a.txt": "a\n" });
	red("module-sums", tree("go mod download"), "lefthook.yml");
	for (const command of ["make check", "bash gate.sh", "./gate", "task full"]) open("module-sums", tree(command));
	open("module-sums", { "go.mod": "module example.com/m\n" });
	open("module-sums", { "go.mod": "m\n", ".github/workflows/c.yml": "jobs:\n  c:\n    uses: made-up/shared/.github/workflows/c.yml@v1\n" });
});

test("a 32-bit target that is built is vetted", () => {
	const mod = { "go.mod": "module example.com/m\n" };
	const tree = (...commands) => ({ ...mod, "lefthook.yml": commands.map((c, n) => `j${n}:\n  run: ${c}\n`).join("") });
	green("vet-32-bit", tree("go build ./..."));
	green("vet-32-bit", tree("GOARCH=arm64 go build ./..."));
	green("vet-32-bit", tree("GOARCH=386 go build ./...", "GOARCH=386 go vet ./..."));
	green("vet-32-bit", tree("GOARCH=386 go build ./...", "GOARCH=386 golangci-lint run"));
	red("vet-32-bit", tree("GOARCH=386 go build ./...", "go vet ./..."), "lefthook.yml");
	red("vet-32-bit", tree("GOARCH=arm go build ./...", "GOARCH=arm64 go vet ./..."), "lefthook.yml");
	const step = (name, arch, command) => `      - name: ${name}\n        env:\n          GOARCH: "${arch}"\n        run: ${command}\n`;
	const flow = (steps) => ({ ...mod, ".github/workflows/c.yml": `jobs:\n  c:\n    steps:\n${steps}` });
	green("vet-32-bit", flow(step("b", "386", "go build ./...") + step("v", "386", "go vet ./...")));
	red("vet-32-bit", flow(step("b", "386", "go build ./...") + "      - run: go vet ./...\n"), ".github/workflows/c.yml");
	open("vet-32-bit", flow(step("b", "${{ matrix.arch }}", "go build ./...")));
	green("vet-32-bit", flow('      - run: go build ./...\n      - run: go vet ./...\n    env:\n      GOARCH: "386"\n'));
	open("vet-32-bit", tree("export GOARCH=386", "go vet ./..."));
	red("vet-32-bit", { ...tree("go vet ./..."), ".goreleaser.yaml": "builds:\n  - goarch:\n      - amd64\n      - arm\n" }, ".goreleaser.yaml");
	red("vet-32-bit", { ...tree("go vet ./..."), ".goreleaser.yaml": "builds:\n  - goarch: [amd64, mipsle]\n" }, ".goreleaser.yaml");
});

test("only a run is a command", () => {
	const mod = { "go.mod": "module example.com/m\n" };
	const job = (name, run) => ({ "lefthook.yml": `pre-push:\n  jobs:\n    - name: ${name}\n      run: ${run}\n` });
	red("module-sums", { ...mod, ...job("go mod verify", "echo later") }, "lefthook.yml");
	green("module-sums", { ...mod, ...job("sums", "go mod verify") });
	red("module-sums", { ...mod, "Taskfile.yml": "tasks:\n  sums:\n    desc: tidy, not go mod verify\n    cmds:\n      - go mod tidy\n" }, "Taskfile.yml");
	green("module-sums", { ...mod, "Taskfile.yml": "tasks:\n  sums:\n    desc: the sums\n    cmds:\n      - go mod verify\n" });
	green("module-sums", { ...mod, "Taskfile.yml": "tasks:\n  sums: go mod verify\n" });
	green("module-sums", { ...mod, "Taskfile.yml": "tasks:\n  sums:\n    - go mod verify\n" });
	red("module-sums", { ...mod, ...job("sums", "echo go mod verify") }, "lefthook.yml");
	red("module-sums", { ...mod, ...job("sums", 'echo "then; go mod verify"') }, "lefthook.yml");
	red("module-sums", { ...mod, "lefthook.yml": "pre-push:\n  jobs:\n    - run: go test ./...\n      fail_text: |\n        run: go mod verify\n" }, "lefthook.yml");
	green("module-sums", { ...mod, ".github/workflows/c.yml": "jobs:\n  c:\n    steps:\n      - run: |\n          go mod download\n          GOFLAGS=-mod=mod go mod verify\n" });
	open("module-sums", { ...mod, ...job("sums", "mise exec -- go mod verify") });

	const vet = (name, run) => ({
		...mod,
		".github/workflows/c.yml": `jobs:\n  c:\n    steps:\n      - name: ${name}\n        env:\n          GOARCH: "386"\n        run: ${run}\n`,
	});
	red("vet-32-bit", vet("build, no go vet here", "go build ./..."), ".github/workflows/c.yml");
	green("vet-32-bit", vet("vet", "go vet ./..."));

	const sh = { "x.sh": script };
	green("shell-linted", { ...sh, ...job("shellcheck", "shellcheck x.sh") });
	green("shell-linted", { ...sh, ...job("lint", "time shellcheck x.sh") });
	red("shell-linted", { ...sh, ...job("shellcheck x.sh", "echo shellcheck x.sh") }, "x.sh");
});

test("a command that cannot stop the gate is neither red nor green", () => {
	const mod = { "go.mod": "module example.com/m\n" };
	open("module-sums", { ...mod, "lefthook.yml": hook("go mod verify || true") });
	green("module-sums", { ...mod, "lefthook.yml": hook("go mod verify || exit 1") });
	open("shell-linted", { "x.sh": script, "lefthook.yml": hook("shellcheck x.sh || true") });
	green("shell-linted", { "x.sh": script, "lefthook.yml": hook("shellcheck x.sh || exit 1") });
	const lefthook = (vet) => ({ ...mod, "lefthook.yml": `j0:\n  run: GOARCH=386 go build ./...\nj1:\n  run: GOARCH=386 ${vet}\n` });
	open("vet-32-bit", lefthook("go vet ./... || true"));
	green("vet-32-bit", lefthook("go vet ./... || exit 1"));
});

test("runners, scripts that are run, and gates that are programs", () => {
	const mod = { "go.mod": "module example.com/m\n" };
	green("module-sums", { ...mod, "lefthook.yml": hook("timeout 5m go mod verify") });
	green("shell-linted", { "x.sh": script, "lefthook.yml": hook("sudo timeout 60 shellcheck x.sh") });
	green("module-sums", { ...mod, "Taskfile.yml": "tasks:\n  sums:\n    cmds: [go mod verify]\n" });
	// a script that is only an argument is not run, and its own calls do not count
	red("shell-linted", { "scripts/lint.sh": "#!/bin/sh\nshellcheck other.sh\n", "other.sh": script, "lefthook.yml": hook("shellcheck scripts/lint.sh") }, "other.sh");
	for (const command of ["./bin/gate", "go run ./cmd/gate", "go tool gate", "pnpm run gate", "npm test"]) {
		open("shell-linted", { "x.sh": script, "lefthook.yml": hook(command) });
		open("module-sums", { ...mod, "lefthook.yml": hook(command) });
	}
	for (const command of [".github/ci/x.sh", "timeout 5m x.sh", "yarn gate"]) open("module-sums", { ...mod, ".github/ci/x.sh": script, "x.sh": script, "lefthook.yml": hook(command) });
	red("module-sums", { ...mod, "lefthook.yml": hook("go tool golangci-lint run") }, "lefthook.yml");
	red("shell-linted", { "x.sh": script, "lefthook.yml": hook("pnpm run lint"), "package.json": '{"scripts":{"lint":"eslint ."}}' }, "x.sh");
});

test("calls that cover every script are green beside a finder", () => {
	const flow = { ".github/workflows/c.yml": "jobs:\n  c:\n    steps:\n      - run: shellcheck x.sh\n" };
	green("shell-linted", { "x.sh": script, "lefthook.yml": hook("shellcheck {staged_files}"), ...flow });
	open("shell-linted", { "x.sh": script, "lefthook.yml": "pre-push:\n  jobs:\n    - root: tools\n      run: shellcheck x.sh\n" });
});

test("32-bit builds that are not written as GOARCH before a command", () => {
	const mod = { "go.mod": "module example.com/m\n" };
	const release = (body) => ({ ...mod, "lefthook.yml": hook("go vet ./..."), ".goreleaser.yaml": body });
	red("vet-32-bit", release("version: 2\n"), ".goreleaser.yaml");
	red("vet-32-bit", release("builds:\n  - id: a\n    goarch: [amd64]\n  - id: b\n"), ".goreleaser.yaml");
	green("vet-32-bit", release("builds:\n  - skip: true\n"));
	green("vet-32-bit", release("builds:\n  - targets:\n      - linux_amd64_v1\n      - darwin_arm64\n"));
	red("vet-32-bit", release("builds:\n  - targets:\n      - linux_arm_6\n"), ".goreleaser.yaml");
	open("vet-32-bit", release("builds:\n  - targets: [go_first_class]\n"));
	const flow = (step) => ({ ...mod, ".github/workflows/c.yml": `jobs:\n  c:\n    steps:\n${step}      - run: go vet ./...\n` });
	red("vet-32-bit", flow("      - run: go build ./...\n        env: {GOARCH: 386}\n"), ".github/workflows/c.yml");
	open("vet-32-bit", flow('      - run: echo "GOARCH=386" >> $GITHUB_ENV\n'));
	for (const [path, text] of [["build.sh", "#!/bin/sh\nGOARCH=386 go build\n"], ["Makefile", "b:\n\tGOARCH=arm go build\n"], ["justfile", "b:\n  GOARCH=mips go build\n"]]) {
		open("vet-32-bit", { ...mod, "lefthook.yml": hook("go vet ./..."), [path]: text });
	}
	green("vet-32-bit", { ...mod, "lefthook.yml": hook("go vet ./..."), "build.sh": "#!/bin/sh\nGOARCH=arm64 go build\n" });
});

test("a list of commands goes on after an item with keys", () => {
	const mod = { "go.mod": "module example.com/m\n" };
	for (const first of ["- cmd: go mod download", "- cmd: |\n          go mod download", "- for: [a]\n        cmd: echo {{.ITEM}}"]) {
		green("module-sums", { ...mod, "Taskfile.yml": `tasks:\n  sums:\n    cmds:\n      ${first}\n      - go mod verify\n` });
		red("vet-32-bit", { ...mod, "Taskfile.yml": `tasks:\n  b:\n    cmds:\n      ${first}\n      - GOARCH=386 go build\n` }, "Taskfile.yml");
	}
	green("module-sums", { ...mod, "lefthook.yml": "j:\n  run: >\n    go mod\n    verify\n" });
});

test("GoReleaser's lists and defaults", () => {
	const release = (body) => ({ "go.mod": "module example.com/m\n", "lefthook.yml": hook("go vet ./..."), ".goreleaser.yaml": body });
	red("vet-32-bit", release("builds:\n  - goarch:\n      - amd64\n      # 32 bit\n      - 386\n"), ".goreleaser.yaml");
	red("vet-32-bit", release("builds:\n  - id: a\n    ignore:\n      - goos: windows\n        goarch: arm64\n"), ".goreleaser.yaml");
	green("vet-32-bit", release("builds:\n  - goos: [darwin]\n"));
	red("vet-32-bit", release("builds:\n  - goos: [freebsd]\n"), ".goreleaser.yaml");
	red("vet-32-bit", release("builds:\n  - goos:\n      - darwin\n      - linux\n"), ".goreleaser.yaml");
	open("vet-32-bit", release("builds:\n  - <<: *base\n    id: a\n"));
});

test("what cannot be read is asked before a script is called unlinted", () => {
	const two = { "x.sh": script, "y.sh": script };
	for (const more of ["uses: made-up/action-shellcheck@v1", "run: docker run made-up shellcheck y.sh", 'run: docker run --rm -v "$PWD:/mnt" koalaman/shellcheck:stable y.sh', "run: ./bin/gate", "run: bash tools/missing.sh"]) {
		open("shell-linted", { ...two, "lefthook.yml": hook("shellcheck x.sh"), ".github/workflows/c.yml": `jobs:\n  c:\n    steps:\n      - ${more}\n` });
	}
	red("shell-linted", { ...two, "lefthook.yml": hook("shellcheck x.sh"), ".github/workflows/c.yml": "jobs:\n  c:\n    steps:\n      - run: sudo apt-get install -y shellcheck\n" }, "y.sh");
	for (const asked of ["command -v shellcheck", "which shellcheck"]) red("shell-linted", { ...two, "lefthook.yml": hook("shellcheck x.sh"), ".github/workflows/c.yml": `jobs:\n  c:\n    steps:\n      - run: ${asked}\n` }, "y.sh");
	open("shell-linted", { "x.sh": script, ".github/workflows/c.yml": "jobs:\n  c:\n    uses: made-up/shared/.github/workflows/c.yml@v1\n" });
	const scripts = "pre-push:\n  scripts:\n    lint.sh:\n      runner: bash\n";
	open("shell-linted", { "x.sh": script, "lefthook.yml": scripts });
	open("module-sums", { "go.mod": "module example.com/m\n", "lefthook.yml": scripts });
});

test("a failure that stops nothing", () => {
	const mod = { "go.mod": "module example.com/m\n" };
	for (const command of ["go mod verify || exit 0", "go mod verify || log failed", "go mod verify | tee out", "if go mod verify; then :; fi", "go mod verify && echo ok || true"]) {
		open("module-sums", { ...mod, "lefthook.yml": hook(command) });
	}
	for (const command of ["go mod verify || { echo no; exit 1; }", "go mod verify || false", "if ! go mod verify; then exit 1; fi"]) {
		green("module-sums", { ...mod, "lefthook.yml": hook(command) });
	}
	for (const key of ["continue-on-error", "ignore_error"]) {
		open("module-sums", { ...mod, ".github/workflows/c.yml": `jobs:\n  c:\n    steps:\n      - run: go mod verify\n        ${key}: true\n` });
	}
});

test("an entry it does not know is not judged", () => {
	open("other", { a: "" });
});

test("the release gate runs the race detector", () => {
	const flow = (command) => `jobs:\n  test:\n    steps:\n      - run: ${command}\n`;
	const code = "package a\n\nfunc f() {\n\tgo func() {}()\n}\n";
	const race = (command, go = code) =>
		check({
			entries: [{ entry: "go-race-release", places: { releaseGate: [".github/workflows/release.yml"] } }],
			files: { "go.mod": "module a\n", "a.go": go, ".github/workflows/release.yml": flow(command) },
		});
	const found = (command, go) => race(command, go).findings.map((f) => f.path);
	assert.deepEqual(found("go test -race ./..."), []);
	assert.deepEqual(found("go test ./...", "package a\n\n// go func() {}()\n"), []);
	for (const go of ["go s.h[i].run()", "go (*T).run(t)"]) {
		assert.deepEqual(found("go test ./...", `package a\n\nfunc f() {\n\t${go}\n}\n`), [".github/workflows/release.yml"], go);
	}
	for (const command of ["go test ./...", "echo go test -race ./...", "go test ./... # -race"]) {
		assert.deepEqual(found(command), [".github/workflows/release.yml"], command);
	}
	for (const command of ["just race", "go test -race ./... || true", "go test $FLAGS ./..."]) {
		assert.equal(race(command).notJudged.length, 1, command);
	}
	assert.equal(run("go-race-release", { "a.go": code }).notJudged.length, 1);
});

test("the race run is followed into a make or task target", () => {
	const race = (command, more) =>
		check({
			entries: [{ entry: "go-race-release", places: { releaseGate: ["release.yml"] } }],
			files: { "a.go": "package a\n\nfunc f() {\n\tgo f()\n}\n", "release.yml": `jobs:\n  t:\n    steps:\n      - run: ${command}\n`, ...more },
		});
	const held = (command, more) => assert.deepEqual(race(command, more), { findings: [], notJudged: [] }, command);
	const red = (command, more) => assert.equal(race(command, more).findings.length, 1, command);
	const said = (command, more, name) => {
		const done = race(command, more);
		assert.deepEqual(done.findings, [], command);
		assert.match(done.notJudged[0].reason, name, command);
	};
	const make = (body) => ({ Makefile: `GO := go\n\n${body}` });
	const task = (body) => ({ "Taskfile.yml": `version: '3'\ntasks:\n${body}` });
	held("make race", make("race:\n\tgo test -race ./...\n"));
	held("make race", make(".PHONY: race\nrace: all-race\nall-race:\n\t@go test -race ./...\n"));
	held("make check", make("check:\n\t$(MAKE) race\nrace:\n\tgo test -race ./...\n"));
	red("make race", make("race:\n\tgo test ./...\n\t@echo go test -race\n"));
	said("make race", make("test:\n\tgo test ./...\n"), /make race.*no such target/);
	said("make race", {}, /no Makefile/);
	said("make race", make("race:\n\t$(GO) test -race ./...\n"), /\$GO test/);
	said("make race", make("race:\n\t./scripts/race.sh\n"), /race\.sh/);
	said("make race", make("race:\n\t-go test -race ./...\n"), /swallowed/);
	said("make $TARGET", make("race:\n\tgo test -race ./...\n"), /plain target name/);
	said("make", make("race:\n\tgo test -race ./...\n"), /no target named/);
	said("make race", make("race:\n\t$(MAKE) race\n"), /make race/);
	held("task test", task("  test:race:\n    cmds:\n      - go test ./...\n  test:\n    cmds:\n      - go test -race ./...\n"));
	red("task test", task("  test:race:\n    cmds:\n      - go test -race ./...\n  test:\n    cmds:\n      - go test ./...\n"));
	said("make race", make("race:\n\t$(GO) test $(RACE) ./...\n"), /\$GO test/);
	said("task race", task("  race:\n    cmds:\n      - go test {{.FLAGS}} ./...\n"), /variable/);
	said("task race", task("  race:\n    cmds:\n      - '{{.GO}} test ./...'\n"), /\{\{\.GO\}\} test/);
	said("make race", make("race:\nifdef RACE\n\tgo test -race ./...\nelse\n\tgo test ./...\nendif\n"), /conditional/);
	said("make race", make("ifdef RACE\nrace:\n\tgo test -race ./...\nendif\n"), /conditional/);
	const passing = make("race:\n\tgo test -race ./...\n");
	said("cd sub && make race", passing, /another folder/);
	said("make race\n        working-directory: sub", passing, /another folder/);
	said("make race -n", passing, /-n, which is no plain/);
	said("task race --dry", task("  race: go test -race ./...\n"), /--dry/);
	said("task check", task("  check:\n    ignore_error: true\n    cmds:\n      - task: race\n  race: go test -race ./...\n"), /swallowed/);
	said("task race", { "Taskfile.yml": "env:\n  GOFLAGS: -race\ntasks:\n  race: go test ./...\n" }, /GOFLAGS/);
	said("make -C sub race", make("race:\n\tgo test -race ./...\n"), /plain target name/);
	held("task race", task("  race:\n    cmds:\n      - go test -race ./...\n"));
	held("task check", task("  check:\n    cmds:\n      - task: race\n  race: go test -race ./...\n"));
	red("task race", task("  race:\n    cmds:\n      - go test ./...\n  other:\n    cmds:\n      - go test -race ./...\n"));
	said("task race", task("  test:\n    cmds:\n      - go test ./...\n"), /task race.*no such target/);
});

const places = { "release-workflows": [".github/workflows/release.yml"], "api-compare": ["oasdiff breaking"] };
const workflow = (body, named = places) => check({ entries: [{ entry: "supply-release-2", places: named }], files: { ".github/workflows/release.yml": `on: [workflow_dispatch]\njobs:\n${body}` } });
const steps = (...runs) => `  release:\n    steps:\n${runs.map((r) => `      - run: ${r}\n`).join("")}`;
const compare = "oasdiff breaking last.json openapi.json --fail-on ERR";
const tally = (got) => [got.findings.length, got.notJudged.length];

test("a tag pushed before the API compare is red, and after it passes", () => {
	assert.deepEqual(tally(workflow(steps("git push origin v2.0.0", compare))), [1, 0]);
	assert.deepEqual(tally(workflow(steps("gh release create v2.0.0"))), [1, 0]);
	assert.deepEqual(tally(workflow(steps("git push origin --tags", "echo oasdiff breaking"))), [1, 0]);
	assert.deepEqual(tally(workflow(steps(compare, "git push origin v2.0.0"))), [0, 0]);
});

test("the compare holds from a needed job and from no other", () => {
	const jobs = (needs) => `  compare:\n    steps:\n      - run: ${compare}\n  tag:\n${needs}    steps:\n      - run: git push origin refs/tags/v2\n`;
	for (const needs of ["    needs: compare\n", "    needs: [compare]\n", "    needs:\n      - compare\n"]) assert.deepEqual(tally(workflow(jobs(needs))), [0, 0], needs);
	assert.deepEqual(tally(workflow(jobs(""))), [1, 0]);
	assert.deepEqual(tally(workflow(jobs("    needs: compare\n    if: always()\n"))), [1, 0]);
});

test("a push that cannot be told, a lost compare, no tag push and an unfilled place are not judged", () => {
	for (const got of [
		workflow(steps(compare, 'git push origin "$TAG"')),
		workflow(steps(`${compare} || true`, "git push origin v2.0.0")),
		workflow(steps("git push origin main")),
		workflow(steps("git push origin v2.0.0"), { "release-workflows": places["release-workflows"] }),
		workflow(steps("git push origin v2.0.0"), {}),
	]) {
		assert.equal(got.findings.length, 0);
		assert.ok(got.notJudged.length, JSON.stringify(got));
	}
});

test("a release made by a workflow the tag starts is not judged, whatever it compares", () => {
	for (const on of ["on:\n  push:\n    tags: ['v*']\n", "on: release\n", "on:\n  release:\n    types: [published]\n", "on: [release]\n"]) {
		const got = check({ entries: [{ entry: "supply-release-2", places }], files: { ".github/workflows/release.yml": `${on}jobs:\n${steps(compare, "gh release create v2.0.0")}` } });
		assert.deepEqual(tally(got), [0, 1], on);
		assert.match(got.notJudged[0].reason, /the tag starts this workflow/, on);
	}
});

test("a bare major and a published draft are tag pushes, a draft is none, and a torn needs list is not judged", () => {
	assert.deepEqual(tally(workflow(steps("git push origin v2"))), [1, 0]);
	assert.deepEqual(tally(workflow(steps("gh release edit v2.0.0 --draft=false"))), [1, 0]);
	assert.deepEqual(tally(workflow(steps("gh release create v2.0.0 --draft"))), [0, 1]);
	const torn = `  compare:\n    steps:\n      - run: ${compare}\n  tag:\n    needs: [compare,\n      build]\n    steps:\n      - run: git push origin v2.0.0\n`;
	assert.deepEqual(tally(workflow(torn)), [0, 1]);
});

test("a compare that may run behind another command or a named action is not judged, and a checkout is none", () => {
	for (const first of ["make api-compare", "task compare", "./scripts/compare.sh", "bash scripts/compare.sh"]) assert.deepEqual(tally(workflow(steps(first, "git push origin v2.0.0"))), [0, 1], first);
	const used = (action) => `  release:\n    steps:\n      - uses: ${action}\n      - run: git push origin v2.0.0\n`;
	assert.deepEqual(tally(workflow(used("oasdiff/oasdiff-action/breaking@v0"))), [0, 1]);
	assert.deepEqual(tally(workflow(used("actions/checkout@v4"))), [1, 0]);
});
