// After a project is set up: check by the walked gragas and by a build of main,
// on the same folder. Red is what ends 0 with main's build and not with the
// walked one; what is red with both is said and holds nothing. A project main's
// build set up is also upgraded by the walked one.
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

export function besideMain({ which, sample, root, dir, run, commit, red, approve, step, dryRun }) {
  const main = process.env.WALK_MAIN;
  const rows = [];
  const row = (when) => {
    const was = run([main, "check"], dir);
    const is = run(["gragas", "check"], dir);
    let verdict = "both end 0";
    if (was.status === 0 && is.status !== 0) verdict = "RED";
    else if (was.status !== 0 && is.status !== 0) verdict = "red with both, holds nothing";
    else if (was.status !== 0) verdict = "main's build ends not 0 here, the walked one 0";
    rows.push(`ROW ${which} | ${when} | main ${was.status} | walked ${is.status} | ${verdict}`);
    console.log(rows.at(-1));
    if (verdict === "RED") red(`${when}: check ends ${is.status} where main's build ends 0`, is.out);
    return is;
  };
  const record = () => {
    const at = join(dir, ".gragas", "baseline.jsonl");
    console.log(`--- ${at}\n${existsSync(at) ? readFileSync(at, "utf8") : "(no record)"}`);
  };

  if (!sample.old) {
    step("step 7: check, by both builds");
    row("set up by the walked build");
  } else {
    step("step 7: check the project main's build set up");
    row("as main's build set it up");
    step("step 8: upgrade with the walked build");
    record();
    const plan = run(["gragas", "upgrade"], dir);
    const taken = /^\s+(gragas upgrade[A-Za-z0-9 ._:,/=-]* --apply(?: --publisher [A-Za-z0-9.-]+)*)$/m.exec(plan.out)?.[1];
    if (!taken || !dryRun(plan)) red(`upgrade shows no plan with its apply line (exit ${plan.status})`, plan.out);
    else {
      const done = run(taken.split(" "), dir);
      if (done.status !== 0) red(`upgrade's apply ends ${done.status}`, done.out);
    }
    record();
    approve(dir);
    const made = commit("upgraded");
    if (!made.ok) red("the commit after upgrade is refused", made.out);
    row("after upgrade");
  }
  if (sample.later) {
    step("step 9: a second bare comment, added after the upgrade");
    const at = join(root, sample.later.file);
    writeFileSync(at, readFileSync(at, "utf8").replace(sample.later.after, `${sample.later.after}\n${sample.later.line}`));
    run(["git", "add", sample.later.file], root);
    const got = row("a second bare comment");
    const name = sample.later.file.split("/").pop();
    if (got.status !== 1 || !got.out.includes(name)) red(`a second bare comment is no finding that names its file (exit ${got.status})`, got.out);
  }
  console.log(`\n${rows.join("\n")}`);
}
