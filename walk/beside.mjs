// After a project is set up: check by the walked gragas and by a build of main,
// on the same folder. Red is what ends 0 with main's build and not with the
// walked one. What is red with both holds nothing where both end alike, and is
// red otherwise. A project main's build set up is also upgraded by the walked one.
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

// why a check does not end 0: each finding that ends it, its whole row, and each reason it is not ready
export function reasons(out) {
  const held = new Set();
  let findings = false;
  for (const line of out.split("\n")) {
    if (line.startsWith("Findings that end the check")) findings = true;
    else if (!line.trim()) findings = false;
    else if (findings && !line.startsWith("kind ")) held.add(line.trim().replace(/\s+/g, " "));
    const unready = /^\s*not ready\s{2}(.+?)(?:; \d+ findings?\b.*)?$/.exec(line);
    if (unready) for (const why of unready[1].split("; ")) held.add(why);
  }
  return held;
}

// both builds end alike: the same status, and no reason of the walked one that main's lacks
export function alike(was, is) {
  const main = reasons(was.out);
  const walked = [...reasons(is.out)];
  return was.status === is.status && walked.length > 0 && walked.every((why) => main.has(why));
}

// an upgrade to the release the lock holds has nothing to write where main's
// build already wrote all the walked one would, and then it shows no plan
export function nothingToUpgrade(plan) {
  return plan.status === 0 && /: nothing to upgrade$/.test(plan.out.replace(/\s+/g, " ").trim());
}

export function besideMain({ which, sample, root, dir, run, commit, atMergeBase, red, approve, step, dryRun, expected }) {
  const main = process.env.WALK_MAIN;
  const rows = [];
  // found: a finding is what this row is for, so its end is not held against main's
  const row = (when, found = false) => {
    const was = run([main, "check"], dir);
    const is = run(["gragas", "check"], dir);
    // main's build does not know every line of the walked record, and then its end says nothing
    const unread = was.out.replace(/\s+/g, " ").includes("no weaker line is taken as recorded");
    const both = is.status !== 0 && was.status !== 0;
    const same = both && alike(was, is) ? `both end ${is.status} for reasons main's has too, holds nothing` : "";
    let verdict = "both end 0";
    if (unread) verdict = `main's build can't read the record${is.status === 0 ? "" : `, ${same || "RED"}`}`;
    else if (was.status === 0 && is.status !== 0) verdict = "RED";
    else if (both) verdict = same || "RED";
    else if (was.status !== 0) verdict = "main's build ends not 0 here, the walked one 0";
    if (found) verdict = "a finding is asked of the walked build";
    rows.push(`ROW ${which} | ${when} | main ${was.status} | walked ${is.status} | ${verdict}`);
    console.log(rows.at(-1));
    if (verdict.endsWith("RED")) red(`${when}: check ends ${is.status}, main's build ${was.status}${unread ? ", which can't read the record" : ""}`, is.out);
    return is;
  };
  let last;
  const record = () => {
    const at = join(dir, ".gragas", "baseline.jsonl");
    console.log(`--- ${at}\n${existsSync(at) ? readFileSync(at, "utf8") : "(no record)"}`);
  };

  if (!sample.old) {
    step("step 7: check, by both builds");
    last = row("set up by the walked build");
  } else {
    step("step 7: check the project main's build set up");
    row("as main's build set it up");
    step("step 8: upgrade with the walked build");
    record();
    const plan = run(["gragas", "upgrade"], dir);
    const taken = /^\s+(gragas upgrade[A-Za-z0-9 ._:,/=-]* --apply(?: --publisher [A-Za-z0-9.-]+)*)$/m.exec(plan.out)?.[1];
    if (nothingToUpgrade(plan)) console.log(`CHANGED ${which} | upgrade has nothing to write after main's set-up, so no apply is played`);
    else if (!taken || !dryRun(plan)) red(`upgrade shows no plan with its apply line (exit ${plan.status})`, plan.out);
    else {
      const done = run(taken.split(" "), dir);
      if (done.status !== 0) red(`upgrade's apply ends ${done.status}`, done.out);
    }
    record();
    approve(dir);
    const made = commit("upgraded");
    if (!made.ok && !expected(made.out)) red("the commit after upgrade is refused", made.out);
    atMergeBase();
    last = row("after upgrade");
  }
  if (sample.later) {
    step("step 9: a second bare comment, added after the upgrade");
    const at = join(root, sample.later.file);
    writeFileSync(at, readFileSync(at, "utf8").replace(sample.later.after, `${sample.later.after}\n${sample.later.line}`));
    run(["git", "add", sample.later.file], root);
    const got = row("a second bare comment", true);
    const added = `${sample.later.file.split("/").pop()}:${readFileSync(at, "utf8").split("\n").indexOf(sample.later.line) + 1}`;
    if (last.status !== 0) red(`step 9 shows nothing: check ended ${last.status} before the second comment`, last.out);
    else if (got.status !== 1 || !got.out.includes(added)) red(`a second bare comment is no finding that names ${added} (exit ${got.status})`, got.out);
  }
  console.log(`\n${rows.join("\n")}`);
}
