// What a run says: which findings the known list doesn't hold, which of its
// lines were not found again, the lines a person reads, and the one file a
// later check reads. Pure but for the reporter at the end.
import { execFileSync } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { entries } from "./matrix.mjs";
import { itemsAttachment, partItems, recordText } from "./record.mjs";

/**
 * The items of one record: a page-state for each listed, what each case saw, what journeys said, and
 * the parts. `listed` is [page, state] pairs and `cases` the attachments' contents.
 */
export function itemsOf(listed, cases, said) {
  const states = new Map(listed.map((pair) => [JSON.stringify(pair), pair]));
  const withParts = cases.filter((one) => one.parts !== undefined);
  const parts =
    withParts.length === 0
      ? []
      : partItems(
          withParts[0].parts.path,
          Buffer.from(withParts[0].parts.list, "utf8"),
          withParts.map((one) => one.parts.looks),
        );
  return [
    ...[...states.values()].map(([page, state]) => ({
      item: "page-state",
      page,
      state,
    })),
    // The same item from two cases, as a project's list, is written once.
    ...new Map(
      cases
        .flatMap((one) => one.items ?? [])
        .map((one) => [JSON.stringify(one), one]),
    ).values(),
    ...said,
    ...parts,
  ];
}

export const limits = Object.freeze({ findings: 2000, text: 200 });
export const attachment = "browser-kit";

// Names come from the page under test: one line, bounded, and no key mark.
const plain = (value) =>
  String(value ?? "")
    .replace(/[\u0000-\u001f\u007f|]+/g, " ")
    .slice(0, limits.text);

/** A finding's line in the known list. A console event's line and column are
 *  left out: they move with every build. */
export function key(run, finding) {
  const touch = run.touch ? "touch" : "pointer";
  return [
    run.page,
    run.state,
    run.width,
    touch,
    run.theme,
    finding.entry,
    plain(finding.where),
    plain(finding.what),
  ].join("|");
}

/** The lines of a case's findings, in order. The second of one key is "#2", so
 *  that a known line holds one finding and never the next like it. */
export function keys(run, findings) {
  const seen = new Map();
  return findings.map((finding) => {
    const line = key(run, finding);
    const nth = (seen.get(line) ?? 0) + 1;
    seen.set(line, nth);
    return nth === 1 ? line : `${line}#${nth}`;
  });
}

const inCase = (run, line) =>
  line.startsWith(
    `${run.page}|${run.state}|${run.width}|${run.touch ? "touch" : "pointer"}|${run.theme}|`,
  );

/**
 * One case's findings against the known list. A line is stale only where its
 * entry was looked at in this case: what was not judged proves nothing fixed.
 */
export function judge(run, findings, notJudged, known) {
  const held = new Set(known);
  const found = new Set();
  const fresh = [];
  keys(run, findings).forEach((line, at) => {
    found.add(line);
    if (!held.has(line)) fresh.push(findings[at]);
  });
  const unjudged = new Set(notJudged.map((n) => n.entry));
  const stale = [...held].filter((line) => {
    if (!inCase(run, line) || found.has(line)) return false;
    const entry = line.split("|")[5];
    return run.looks.includes(entry) && !unjudged.has(entry);
  });
  return {
    name: run.name,
    fresh,
    known: findings.length - fresh.length,
    stale,
    notJudged,
    // Not judged is never green.
    failed: fresh.length > 0 || notJudged.length > 0,
  };
}

/** The line of a finding. It quotes no text of the page. */
export function line(run, finding) {
  const at = finding.at === undefined ? "" : ` at ${plain(finding.at)}`;
  return `${run.name} ${finding.entry}: ${plain(finding.where)} ${plain(finding.what)}${at}`;
}

/** What a failed case says, or the empty text for one that passed. */
export function failure(run, result) {
  if (!result.failed) return "";
  return [
    ...result.fresh.map((finding) => line(run, finding)),
    ...result.notJudged.map(
      (n) => `${run.name} ${n.entry}: not judged, ${plain(n.why)}`,
    ),
  ].join("\n");
}

/** The record of one case, as the test attaches it. */
export function record(run, findings, result) {
  const lines = keys(run, findings);
  return {
    name: run.name,
    ran: {
      width: run.width,
      theme: run.theme,
      touch: run.touch,
      looks: run.looks,
    },
    failed: result.failed,
    findings: findings.map((finding, at) => ({
      entry: finding.entry,
      rule: entries[finding.entry],
      key: lines[at],
      known: !result.fresh.includes(finding),
    })),
    notJudged: result.notJudged,
    stale: result.stale,
  };
}

// What the opened cases covered, so that a narrowed config is seen in the file.
function covered(records) {
  const ran = records.map((r) => r.ran);
  const each = (values) =>
    [...new Set(values)].sort((a, b) => (a < b ? -1 : 1));
  const widths = (keep) => each(ran.filter(keep).map((r) => r.width));
  return {
    widths: widths((r) => !r.touch),
    touchWidths: widths((r) => r.touch),
    axeWidths: widths((r) => r.looks.includes("web-accessibility-1-axe")),
    themes: each(ran.map((r) => r.theme)),
    entries: each(ran.flatMap((r) => r.looks)),
  };
}

/** The one file's content. A case with no record was not opened: it failed. */
export function made(records, unopened) {
  const all = records.flatMap((r) => r.findings);
  return {
    format: "browser-kit/1",
    ran: covered(records),
    cases: {
      run: records.length,
      failed: records.filter((r) => r.failed).length,
      unopened: unopened.length,
    },
    unopened: unopened.slice(0, limits.findings).map(plain),
    findings: all.slice(0, limits.findings),
    notJudged: records
      .flatMap((r) => r.notJudged.map((n) => ({ case: r.name, ...n })))
      .slice(0, limits.findings),
    stale: records.flatMap((r) => r.stale).slice(0, limits.findings),
    cut: all.length > limits.findings,
  };
}

/** Playwright's reporter: it writes each file once, whatever the workers did. */
export default class BrowserKitReporter {
  #out;
  #record;
  #commit;
  #began = new Date().toISOString();
  #listed = [];
  #records = new Map();
  #said = new Map();
  #unopened = new Set();

  constructor(options = {}) {
    this.#out = resolve(options.out ?? "browser-kit-made/findings.json");
    // A record's path, where a run is recorded; "{project}" gives each Playwright project its own.
    this.#record = options.record;
    this.#commit = options.commit;
  }

  onBegin(config, suite) {
    for (const test of suite.allTests()) {
      for (const note of test.annotations) {
        if (note.type === attachment) {
          this.#listed.push({
            project: projectOf(test),
            pair: JSON.parse(note.description),
          });
        }
      }
    }
  }

  onTestEnd(test, result) {
    const project = projectOf(test);
    const said = result.attachments.filter((a) => a.name === itemsAttachment);
    this.#said.set(test.id, {
      project,
      items: said.flatMap((a) => JSON.parse(a.body.toString("utf8"))),
    });
    if (!test.annotations.some((a) => a.type === attachment)) return;
    const held = result.attachments.find((a) => a.name === attachment);
    // A retried case counts once, by its last try.
    this.#records.delete(test.id);
    this.#unopened.delete(test.id);
    if (held?.body === undefined) this.#unopened.add(test.id);
    else
      this.#records.set(test.id, {
        project,
        ...JSON.parse(held.body.toString("utf8")),
      });
  }

  onEnd(result) {
    const lost = [];
    const content = made([...this.#records.values()], [...this.#unopened]);
    write(this.#out, `${JSON.stringify(content, null, 2)}\n`);
    if (this.#record !== undefined)
      this.#writeRecords(result.status === "passed", (why) => lost.push(why));
    for (const why of lost) console.error(why);
    return lost.length > 0 ? { status: "failed" } : undefined;
  }

  #writeRecords(passed, lost) {
    const run = {
      commit:
        this.#commit ??
        process.env.GITHUB_SHA ??
        execFileSync("git", ["rev-parse", "HEAD"], { encoding: "utf8" }).trim(),
      began: this.#began,
      ended: new Date().toISOString(),
      passed,
      env: process.env,
    };
    const each = this.#record.includes("{project}");
    const all = [
      ...this.#listed,
      ...this.#records.values(),
      ...this.#said.values(),
    ];
    for (const project of each
      ? new Set(all.map((one) => one.project))
      : [undefined]) {
      const of = (list) =>
        [...list].filter((one) => !each || one.project === project);
      const items = itemsOf(
        of(this.#listed).map((one) => one.pair),
        of(this.#records.values()),
        of(this.#said.values()).flatMap((one) => one.items),
      );
      write(
        resolve(this.#record.replace("{project}", project ?? "")),
        recordText(items, run, lost),
      );
    }
  }
}

const projectOf = (test) => test.parent?.project()?.name ?? "";

const write = (path, text) => {
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, text);
};
