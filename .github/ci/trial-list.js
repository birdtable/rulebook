// Trial only. Runs `gragas validate` on the book as it is. While it refuses a row it can name, writes the words down,
// takes the row out of a throwaway copy and runs again there, at most 15 times. The list stands at the end of the log,
// and the job is red if it is not empty. Nothing from the copy is uploaded.
const fs = require("fs");
const os = require("os");
const path = require("path");
const { execFileSync, spawnSync } = require("child_process");

const limit = 15;
const source = process.cwd();
let dir = source;
const list = [];

function validate() {
  const run = spawnSync("gragas", ["validate"], { cwd: dir, encoding: "utf8", maxBuffer: 1e8 });
  const out = `${run.stdout || ""}${run.stderr || ""}${run.error ? run.error.message : ""}`;
  console.log(out);
  return { ok: run.status === 0, out };
}

const lines = (file) => fs.readFileSync(file, "utf8").split("\n").filter(Boolean);
const write = (file, rows) => fs.writeFileSync(file, rows.map((r) => `${r}\n`).join(""));

function ruleFiles(folder) {
  return fs.readdirSync(folder, { withFileTypes: true }).flatMap((e) => {
    const at = path.join(folder, e.name);
    if (e.isDirectory()) return ruleFiles(at);
    return e.name.endsWith(".jsonl") && path.basename(folder) === "rules" ? [at] : [];
  });
}

function dropRules(file, unwanted) {
  const gone = [];
  write(file, lines(file).filter((line, i) => {
    const rule = JSON.parse(line);
    if (!unwanted(rule, i + 1)) return true;
    gone.push(rule.rule_id || rule.id);
    return false;
  }));
  for (const id of gone) fs.rmSync(path.join(dir, "rulebook/pairs", id), { recursive: true, force: true });
  return gone;
}

const fills = (rule, place) =>
  (rule.bindings || []).some((b) =>
    Object.values(b.fills || {}).some((v) => v.replace(/^!/, "").split("|")[0].split(".")[0] === place));

// Takes out what the output names; returns what was taken, or nothing when it names no row that can be found.
function takeOut(out) {
  const taken = [];
  const rows = new Map();
  for (const m of out.matchAll(/rule line (\d+) of (\S+?\.jsonl), rule ([a-z0-9.-]+)/g)) rows.set(m[3], m[2]);
  for (const [id, file] of rows) {
    const at = path.join(dir, "rulebook", file);
    if (fs.existsSync(at) && dropRules(at, (r) => (r.rule_id || r.id) === id).length) taken.push(`rule ${id} of ${file}`);
  }
  const places = path.join(dir, "rulebook/places.jsonl");
  for (const name of new Set([...out.matchAll(/the place ([a-z0-9-]+)/g)].map((m) => m[1]))) {
    const rest = lines(places).filter((line) => JSON.parse(line).place_id !== name);
    if (rest.length === lines(places).length) continue;
    write(places, rest);
    const gone = ruleFiles(path.join(dir, "rulebook")).flatMap((f) => dropRules(f, (r) => fills(r, name)));
    taken.push(`place ${name} and the rules that fill it (${gone.join(" ") || "none"})`);
  }
  return taken;
}

function end(why) {
  console.log(`\n== what gragas validate refused (${list.length})`);
  for (const item of list) console.log(`\nrun ${item.run}: ${item.taken}\n${item.words}`);
  console.log(`\n== ${why}`);
  process.exit(list.length === 0 ? 0 : 1);
}

let result = validate();
if (result.ok) end("nothing refused");
dir = path.join(process.env.RUNNER_TEMP || os.tmpdir(), "throwaway-copy");
fs.cpSync(source, dir, { recursive: true, verbatimSymlinks: true });
for (let run = 1; run <= limit; run += 1) {
  const words = result.out.split("\n").filter((l) => /rule line \d+ of|the place [a-z0-9-]+/.test(l)).join("\n");
  const taken = takeOut(result.out);
  if (!taken.length) {
    list.push({ run, taken: "no row found in these words", words: result.out });
    end("stopped at a finding that names no row this job can find");
  }
  list.push({ run, taken: taken.join("; "), words });
  execFileSync("git", ["add", "-A", "rulebook"], { cwd: dir });
  execFileSync("git", ["-c", "user.name=trial", "-c", "user.email=trial@invalid", "commit", "-qm", "trial: rows taken out"], { cwd: dir });
  result = validate();
  if (result.ok) end("the copy without those rows passes; the book does not");
}
end(`stopped after ${limit} runs with gragas still refusing`);
