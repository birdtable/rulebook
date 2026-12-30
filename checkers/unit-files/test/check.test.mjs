// Runs every entry over its own pair: the bad side is found at its path, the good side gives nothing.
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { join, relative, sep } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { check, ENTRIES } from "../check.mjs";

const here = fileURLToPath(new URL(".", import.meta.url));
const pairs = [
	{ entry: "restart", pair: "daemon.units.3/1", path: "deploy/appd.service" },
	{ entry: "keep-alive", pair: "daemon.units.3/2", path: "deploy/com.example.appd.plist" },
	{ entry: "ready", pair: "daemon.health.2/1", path: "deploy/appd.service" },
	{ entry: "well-formed", pair: "daemon.units.1/1", path: "deploy/com.example.appd.plist" },
	{ entry: "templated", pair: "daemon.units.1/2", path: "scripts/appd.service" },
	{ entry: "identity", pair: "daemon.units.2/1", path: "deploy/appd.service" },
	{ entry: "sandbox", pair: "daemon.units.2/2", path: "deploy/appd.service" },
	{ entry: "trust-line", pair: "daemon.units.2/3", path: "docs/appd.md" },
	{ entry: "socket", pair: "daemon.lifecycle.5/1", path: "deploy/appd.service" },
	{ entry: "image", pair: "supply.release.9/1", path: "Dockerfile", place: "Dockerfile" },
];

function read(dir) {
	const files = {};
	for (const e of readdirSync(dir, { recursive: true, withFileTypes: true })) {
		if (!e.isFile()) continue;
		const at = join(e.parentPath, e.name);
		files[relative(dir, at).split(sep).join("/")] = readFileSync(at, "utf8");
	}
	return files;
}

const PLACES = { "unit-templates": ["deploy"], "daemon-notes": ["docs/appd.md"] };
const run = (entry, files, place = "deploy") => check({ entries: [{ entry, places: { ...PLACES, files: place } }], files });
const unit = (service, head = "") => `[Unit]\n${head}\n[Service]\nExecStart=/usr/bin/appd\n${service}\n`;
const plist = (alive) => `<plist version="1.0"><dict><key>KeepAlive</key>${alive}</dict></plist>`;
const count = (entry, name, text) => run(entry, { [`deploy/${name}`]: text }).findings.length;

for (const { entry, pair, path, place } of pairs) {
	const dir = join(here, "pairs", ...pair.split("/"));
	test(`${entry} over ${pair}`, () => {
		assert.deepEqual(run(entry, read(join(dir, "good")), place), { findings: [], notJudged: [] });
		const { findings, notJudged } = run(entry, read(join(dir, "bad")), place);
		assert.deepEqual(notJudged, []);
		assert.ok(findings.some((f) => f.path === path), `found at ${findings.map((f) => f.path)}, not at ${path}`);
		for (const f of findings) assert.deepEqual([f.entry, f.line > 0, f.message !== ""], [entry, true, true]);
	});
}

test("every entry has a pair", () => {
	assert.deepEqual(pairs.map((p) => p.entry).sort(), Object.keys(ENTRIES).sort());
});

test("a restart on failure with a backoff, a limit and a window passes", () => {
	const text = unit("Restart=on-failure\nRestartSec=5", "StartLimitBurst=5\nStartLimitIntervalSec=300");
	assert.equal(count("restart", "a.service", text), 0);
});

test("a restart after a clean exit fails", () => {
	assert.equal(count("restart", "a.service", unit("Restart=always")), 1);
	assert.equal(count("keep-alive", "a.plist", plist("<true/>")), 1);
	assert.equal(count("keep-alive", "a.plist", plist("<dict><key>SuccessfulExit</key><true/></dict>")), 1);
});

test("a restart with no backoff, limit or window is three findings, at its line", () => {
	const { findings } = run("restart", { "deploy/a.service": unit("Restart=on-failure") });
	assert.deepEqual(findings.map((f) => f.line), [5, 5, 5]);
});

test("a finding after a continued line or a comment keeps its line", () => {
	const service = unit("Environment=A=1 \\\n B=2\nRestart=always");
	assert.equal(run("restart", { "deploy/a.service": service }).findings[0].line, 7);
	const text = `<plist>\n<!--\n-->\n<dict><key>KeepAlive</key><true/></dict></plist>`;
	assert.equal(run("keep-alive", { "deploy/a.plist": text }).findings[0].line, 4);
});

test("an empty value takes the key out", () => {
	const text = unit("Restart=on-failure\nRestartSec=5\nRestartSec=", "StartLimitBurst=\nStartLimitIntervalSec=300");
	assert.equal(count("restart", "a.service", text), 2);
});

test("no restart, a filled value and a commented KeepAlive pass", () => {
	for (const text of [unit(""), unit("Restart=no")]) {
		assert.equal(count("restart", "a.service", text), 0, text);
	}
	assert.equal(count("keep-alive", "a.plist", plist("<dict><key>SuccessfulExit</key><false/></dict>")), 0);
	assert.equal(count("keep-alive", "a.plist", "<dict><!-- <key>KeepAlive</key><true/> --></dict>"), 0);
});

test("a long-running service that does not notify fails", () => {
	assert.equal(count("ready", "a.service", unit("")), 1);
	assert.equal(count("ready", "a.service", unit("Type=exec")), 1);
	for (const type of ["notify", "notify-reload", "oneshot", "dbus", "forking"]) {
		assert.equal(count("ready", "a.service", unit(`Type=${type}`)), 0, type);
	}
});

test("an entry without its input says why, and is never green", () => {
	const reason = (got) => [got.findings.length, got.notJudged.map((n) => n.reason)];
	assert.deepEqual(reason(check({ entries: [{ entry: "ready" }], files: {} })), [0, ["the place files is not filled"]]);
	assert.deepEqual(reason(run("ready", { "other/a.service": unit("") })), [0, ["no .service file at deploy"]]);
	assert.deepEqual(reason(run("restart", { "deploy/a.service": "" })), [
		0,
		["deploy/a.service is not a text file of the shape this entry reads"],
	]);
	assert.deepEqual(reason(run("keep-alive", { "deploy/a.plist": "bplist00" })), [
		0,
		["deploy/a.plist is not a text file of the shape this entry reads"],
	]);
});

test("a place may be a glob, a file or a folder", () => {
	for (const place of ["deploy/**", "**/*.service", "deploy/a.service", "deploy/"]) {
		assert.equal(run("ready", { "deploy/a.service": unit("") }, place).findings.length, 1, place);
	}
});

test("a comment that ends in a backslash swallows nothing", () => {
	for (const service of ["# ExecStart=old \\\nRestart=always", "Environment=A=1 \\\n# old \\\n B=2\nRestart=always"]) {
		assert.equal(count("restart", "a.service", unit(service)), 1, service);
	}
});

test("with no Type=, a BusName= or no ExecStart= is a right unit", () => {
	assert.equal(count("ready", "a.service", unit("BusName=com.example.appd")), 0);
	assert.equal(count("ready", "a.service", "[Service]\nRemainAfterExit=yes\nExecStop=/usr/bin/appd stop\n"), 0);
});

test("a window or a backoff of 0 is a finding, in any unit", () => {
	for (const nothing of ["0", "0s", "0min"]) {
		const head = `StartLimitBurst=5\nStartLimitIntervalSec=${nothing}`;
		assert.equal(count("restart", "a.service", unit("Restart=on-failure\nRestartSec=5", head)), 1, nothing);
		const sound = "StartLimitBurst=5\nStartLimitIntervalSec=300";
		assert.equal(count("restart", "a.service", unit(`Restart=on-failure\nRestartSec=${nothing}`, sound)), 1, nothing);
	}
});

test("a span that is not zero passes, a long row of zeros too", () => {
	const sound = "StartLimitBurst=5\nStartLimitIntervalSec=300";
	for (const value of ["10s", `${"0".repeat(10000)}!`]) {
		assert.equal(count("restart", "a.service", unit(`Restart=on-failure\nRestartSec=${value}`, sound)), 0);
	}
});

test("a value a template fills is not judged, and says so", () => {
	for (const [entry, key] of [["restart", "Restart"], ["ready", "Type"]]) {
		assert.deepEqual(run(entry, { "deploy/a.service": unit(`${key}={{.Value}}`) }), {
			findings: [],
			notJudged: [{ entry, reason: `deploy/a.service: ${key}= is filled by a template` }],
		});
	}
});

test("a file with no text, or of a form the reader does not know, is not judged", () => {
	for (const entry of ["well-formed", "identity", "socket"]) {
		const got = run(entry, { "deploy/a.plist": null });
		assert.deepEqual([got.findings, got.notJudged.map((n) => n.reason)], [[], ["deploy/a.plist is there without text"]], entry);
	}
	const got = run("well-formed", { "deploy/a.plist": "<plist><dict><key>A</key><![CDATA[x]]></dict></plist>" });
	assert.deepEqual([got.findings, got.notJudged.length], [[], 1]);
});

test("a setting before a section and a line that is no setting are findings at their lines", () => {
	const { findings } = run("well-formed", { "deploy/a.service": "Type=notify\n[Service]\nnot a setting\n" });
	assert.deepEqual(findings.map((f) => f.line), [1, 3]);
});

test("a trust heading with nothing under it is a finding, at its line", () => {
	const empty = run("trust-line", { "docs/appd.md": "# appd\n\n## Trust\n\n## Running it\n\nStart the socket.\n" });
	assert.deepEqual([empty.findings.map((f) => f.line), empty.notJudged], [[3], []]);
});

test("a service a timer or a per-connection socket starts needs no socket of its own name", () => {
	const service = unit("", "");
	assert.equal(run("socket", { "deploy/a.service": service, "deploy/a.timer": "[Timer]\nOnCalendar=daily\n" }).findings.length, 0);
	assert.equal(run("socket", { "deploy/a@.service": service, "deploy/a.socket": "[Socket]\nAccept=yes\n" }).findings.length, 0);
});

test("an empty capability bounding set is a sandbox", () => {
	assert.equal(count("sandbox", "a.service", unit("CapabilityBoundingSet=")), 0);
});

test("a place of the wrong type costs its own entry, and is named", () => {
	for (const [entry, place] of [["templated", "unit-templates"], ["trust-line", "daemon-notes"], ["socket", "resident-decision"]]) {
		const got = check({ entries: [{ entry, places: { files: "deploy", [place]: [5] } }, { entry: "sandbox", places: { files: "deploy" } }], files: { "deploy/appd.service": unit("") } });
		assert.deepEqual(got.notJudged.map((n) => [n.entry, n.reason.includes(place)]), [[entry, true]]);
		assert.equal(got.findings.length, 1);
	}
});

test("a property list whose top value is no dict is not judged", () => {
	for (const entry of ["identity", "socket"]) {
		const got = run(entry, { "deploy/a.plist": '<plist version="1.0"><array><string>x</string></array></plist>' });
		assert.match(got.notJudged[0]?.reason ?? "", /deploy\/a\.plist/);
	}
});

test("image: a stage of the file and scratch need no digest; only the last stage's user counts", () => {
	const of = (text) => run("image", { Dockerfile: text }, "Dockerfile");
	assert.equal(of("FROM a@sha256:1 AS build\nFROM build\nUSER app\n").findings.length, 0);
	assert.equal(of("FROM scratch\nUSER 65532:65532\n").findings.length, 0);
	assert.equal(of("FROM a@sha256:1\nUSER app\nFROM a@sha256:1\n").findings.length, 1);
	assert.equal(of("FROM a@sha256:1\nUSER 0:0\n").findings.length, 1);
	assert.equal(of("FROM a@sha256:1 AS base\nUSER app\nFROM base AS run\n").findings.length, 0);
	assert.equal(of("FROM a@sha256:1\nRUN cat <<< word && echo $((1<<n))\nFROM a:1\nUSER app\n").findings.length, 1);
	assert.equal(of("FROM a@sha256:1\nRUN psql -c \"select 1 \\\n  FROM t\"\nRUN <<EOF\nfrom os import path\nEOF\nUSER app\n").findings.length, 0);
	assert.deepEqual(of("FROM a:1\nUSER app\n").findings.map((f) => f.line), [1]);
	assert.equal(of("# no stage\n").notJudged.length, 1);
	assert.equal(run("image", {}, "Dockerfile").notJudged.length, 1);
});
