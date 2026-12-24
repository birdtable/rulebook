import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { cases } from "../matrix.mjs";
import Reporter, {
  attachment,
  failure,
  judge,
  key,
  limits,
  made,
  record,
} from "../report.mjs";

const [run] = cases({ pages: [{ name: "a", path: "/", ready: "main" }] });
const scroll = {
  entry: "web-layout-1-sideways-scroll",
  where: "html",
  what: "scrolls sideways",
};

test("fails on what the known list doesn't hold", () => {
  const got = judge(run, [scroll], [], []);
  assert.equal(got.failed, true);
  assert.equal(
    failure(run, got),
    "a default 320 light web-layout-1-sideways-scroll: html scrolls sideways",
  );
});

test("passes what the known list holds", () => {
  const got = judge(run, [scroll], [], [key(run, scroll)]);
  assert.equal(got.failed, false);
  assert.equal(got.known, 1);
  assert.equal(failure(run, got), "");
});

test("names a line not found again, and only where it was looked at", () => {
  const held = [key(run, scroll)];
  assert.deepEqual(judge(run, [], [], held).stale, held);
  const unjudged = [{ entry: scroll.entry, why: "x" }];
  assert.deepEqual(judge(run, [], unjudged, held).stale, []);
  assert.deepEqual(judge({ ...run, looks: [] }, [], [], held).stale, []);
  assert.deepEqual(judge({ ...run, width: 390 }, [], [], held).stale, []);
});

test("is not green where an entry was not judged", () => {
  const got = judge(
    run,
    [],
    [{ entry: "web-accessibility-1-axe", why: "axe is not installed" }],
    [],
  );
  assert.equal(got.failed, true);
  assert.match(failure(run, got), /not judged, axe is not installed/);
});

test("keeps a console event's line and column out of its key", () => {
  const event = {
    entry: "web-testing-10-console",
    where: "/app.js",
    what: "console.error",
  };
  assert.equal(key(run, { ...event, at: "3:7" }), key(run, event));
  assert.match(
    failure(run, judge(run, [{ ...event, at: "3:7" }], [], [])),
    /\/app\.js console\.error at 3:7$/,
  );
});

test("keeps a name from the page on one line and out of the key's marks", () => {
  const got = key(run, { ...scroll, where: "div#a|b\nc" });
  assert.equal(got.split("|").length, 8);
  assert.ok(!got.includes("\n"));
});

test("cuts the file at its bound and says so", () => {
  const findings = Array.from({ length: limits.findings + 1 }, (_, n) => ({
    ...scroll,
    where: `div#${n}`,
  }));
  const one = record(run, findings, judge(run, findings, [], []));
  const got = made([one], ["b"]);
  assert.equal(got.findings.length, limits.findings);
  assert.equal(got.cut, true);
  assert.deepEqual(got.cases, { run: 1, failed: 1, unopened: 1 });
  assert.equal(got.findings[0].rule, "web.layout.1");
});

test("writes one file, a retried case once and an unopened one as such", () => {
  const out = join(mkdtempSync(join(tmpdir(), "kit-")), "made", "f.json");
  const reporter = new Reporter({ out });
  const ours = (id) => ({ id, annotations: [{ type: attachment }] });
  const body = Buffer.from(
    JSON.stringify(record(run, [], judge(run, [], [], []))),
  );
  const opened = { attachments: [{ name: attachment, body }] };
  reporter.onTestEnd(ours("1"), { attachments: [] });
  reporter.onTestEnd(ours("1"), opened);
  reporter.onTestEnd(ours("2"), { attachments: [] });
  reporter.onTestEnd({ id: "3", annotations: [] }, opened);
  reporter.onEnd();
  const got = JSON.parse(readFileSync(out, "utf8"));
  assert.deepEqual(got.cases, { run: 1, failed: 0, unopened: 1 });
});

test("gives a repeated finding its own line, so a known line holds one", () => {
  const error = () => ({
    entry: "web-testing-10-console",
    where: "/a.js",
    what: "a console error",
  });
  const [first] = judge(run, [error()], [], []).fresh;
  const line = record(run, [first], judge(run, [first], [], [])).findings[0]
    .key;
  const two = [error(), error()];
  const result = judge(run, two, [], [line]);
  assert.deepEqual(result.fresh, [two[1]]);
  assert.equal(record(run, two, result).findings[1].key, `${line}#2`);
  assert.equal(judge(run, [error()], [], [line, `${line}#2`]).stale.length, 1);
  assert.deepEqual(made([record(run, two, result)], []).ran.widths, [
    run.width,
  ]);
});

test("the record's commit is HEAD's, whatever GITHUB_SHA says", () => {
  const dir = mkdtempSync(join(tmpdir(), "kit-"));
  const had = process.env.GITHUB_SHA;
  process.env.GITHUB_SHA = "b".repeat(40);
  try {
    const reporter = new Reporter({
      out: join(dir, "findings.json"),
      record: join(dir, "record.jsonl"),
    });
    reporter.onBegin({}, { allTests: () => [] });
    reporter.onEnd({ status: "passed" });
  } finally {
    if (had === undefined) delete process.env.GITHUB_SHA;
    else process.env.GITHUB_SHA = had;
  }
  const [line] = readFileSync(join(dir, "record.jsonl"), "utf8").split("\n");
  const head = execFileSync("git", ["rev-parse", "HEAD"], { encoding: "utf8" });
  assert.equal(JSON.parse(line).commit, head.trim());
});
