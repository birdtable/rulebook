// Fills in the rule `gragas rule new` has just written, adds its source and writes its example pair. Run by
// hosted-rerun.sh, once. Prints the rule's id.
import fs from "node:fs";

const file = "rulebook/data/postgres/rules/migrations.jsonl";
const order = "id statement strength status origin files scopes tags reasoning sources relations pairs bindings".split(" ");
const statement = process.argv[2];

const lines = fs.readFileSync(file, "utf8").split("\n");
const at = lines.flatMap((l, i) => (l && JSON.parse(l).statement === statement ? [i] : []));
if (at.length !== 1) throw new Error(`${at.length} rules of that statement`);
const rule = JSON.parse(lines[at[0]]);
const like = lines.filter(Boolean).map((l) => JSON.parse(l)).find((r) => r.id === "postgres.migrations.6");

Object.assign(rule, {
	files: like.files,
	tags: ["data", "postgres", "postgres.migrations", "subject.running"],
	reasoning: {
		definition:
			"A migration that stops part way has applied what stood before the fault, unless it ran in one transaction. Each statement that makes or drops an object says if not exists or if exists, or the whole file runs in one transaction.",
		pros: ["The next run starts from the top and passes what is already there, so nobody repairs the database by hand."],
		cons: [
			"A landed migration that the check refuses is not edited (postgres.migrations.1): the project leaves it out in the linter's own config.",
			"A guard passes an object of the same name and another shape.",
		],
	},
	relations: { relates: ["postgres.migrations.1", "postgres.migrations.6"] },
	pairs: [{ number: 1, target: "migration" }],
	bindings: [
		{
			tool: "squawk",
			target: "migration",
			entry: "prefer-robust-stmts",
			severity: "error",
			rung: 1,
			run_point: "commit",
			pair: 1,
			pair_path: "migrations/0009_parcels.sql",
			misses:
				"A statement in a DO block is not read, and in a file with its own transaction no statement is judged. Only some statements are judged: a new type, view or trigger, and added rows, are not.",
		},
	],
});
lines[at[0]] = JSON.stringify(Object.fromEntries(order.filter((k) => k in rule).map((k) => [k, rule[k]])));
fs.writeFileSync(file, lines.join("\n"));

const pair = `rulebook/pairs/${rule.id}/1`;
fs.mkdirSync(pair, { recursive: true });
const head = "SET lock_timeout = '1s';\nSET statement_timeout = '5s';\n";
fs.writeFileSync(`${pair}/bad.sql`, `${head}ALTER TABLE parcels ADD COLUMN note text;\n`);
fs.writeFileSync(`${pair}/good.sql`, `${head}ALTER TABLE parcels ADD COLUMN IF NOT EXISTS note text;\n`);
console.log(rule.id);
