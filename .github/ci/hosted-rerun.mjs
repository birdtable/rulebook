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

// The mark and its scope: the rule binds a project that declares the mark, and reads its migrations alone.
const mark = "rerunnable-migrations";
const paths = ["**/migrations/**/*.sql"];
const rowsOf = (name) => fs.readFileSync(`rulebook/${name}`, "utf8").split("\n").filter(Boolean).map((l) => JSON.parse(l));
const append = (name, rows) => fs.appendFileSync(`rulebook/${name}`, rows.map((r) => `${JSON.stringify(r)}\n`).join(""));
if (rowsOf("tags.jsonl").some((t) => t.tag_id === mark)) throw new Error(`${mark} is taken`);
const place = 1 + Math.max(0, ...rowsOf("tags.jsonl").filter((t) => t.dimension_id === "mark").map((t) => t.position));
const scope = `s-${1 + Math.max(0, ...rowsOf("scopes.jsonl").map((r) => Number(r.scope_id.slice(2))))}`;
const about = "A project whose migrations can each run again, so the rule that reads them binds it.";
append("tags.jsonl", [
	{ description: about, dimension_id: "mark", name: mark, position: place, tag_id: mark },
	{ description: paths.join(" "), dimension_id: "path", tag_id: `path.${scope}` },
]);
append("tag_matchers.jsonl", paths.map((pattern) => ({ matcher_kind: "path", pattern, tag_id: `path.${scope}` })));
const words = (a) => a.map((w) => JSON.stringify(w)).join(" ");
append("scopes.jsonl", [{ description: `[] [${words(paths)}] [${words([mark])}]`, scope_id: scope }]);
append("scope_tags.jsonl", [mark, `path.${scope}`].map((tag_id) => ({ is_excluded: false, scope_id: scope, tag_id })));

const entry = `${rule.id.replaceAll(".", "_")}_rerun`;
const body = fs.readFileSync(".github/ci/hosted-rerun.rego", "utf8");
const rego = `package gragas.${entry}\n\n${body}`.replaceAll("__ID__", rule.id);

Object.assign(rule, {
	files: ["repository"],
	scopes: [scope],
	tags: ["data", "postgres", "postgres.migrations", "subject.running"],
	reasoning: {
		definition:
			"A migration that stops part way has applied what stood before the fault, unless it ran in one transaction. An added constraint is dropped if it exists first, or asked for by its name in pg_constraint; an added column and a new index say IF NOT EXISTS.",
		pros: ["The next run starts from the top and passes what is already there, so nobody repairs the database by hand."],
		cons: [
			"A landed migration that the check refuses is not edited (postgres.migrations.1): such a project does not declare the mark until it has dealt with it.",
			"A guard passes an object of the same name and another shape.",
			"It refuses a statement in a file that runs in one transaction, which runs again after a fault without a guard.",
			"A project without the mark rerunnable-migrations isn't bound.",
		],
	},
	relations: { relates: ["postgres.migrations.1", "postgres.migrations.6"] },
	pairs: [{ number: 1, target: "migration" }],
	bindings: [
		{
			tool: "conftest",
			target: "migration",
			entry,
			options: { read: "lines", rego },
			severity: "error",
			rung: 1,
			run_point: "commit",
			pair: 1,
			pair_path: "migrations/0009_parcels.sql",
			misses:
				"Only ADD CONSTRAINT, ADD COLUMN and CREATE INDEX are read, in the text of .sql files under a folder named migrations; a guard counts wherever it stands in the file, and text in a string is read as a statement. A table, type, view or trigger, added rows, a column added without the word COLUMN, a constraint whose name a format() call writes and a binary file are not judged.",
		},
	],
});
lines[at[0]] = JSON.stringify(Object.fromEntries(order.filter((k) => k in rule).map((k) => [k, rule[k]])));
fs.writeFileSync(file, lines.join("\n"));

const head = "SET lock_timeout = '1s';\nSET statement_timeout = '5s';\n";
for (const [side, sql] of [
	["bad", "ALTER TABLE parcels ADD COLUMN note text;\n"],
	["good", "ALTER TABLE parcels ADD COLUMN IF NOT EXISTS note text;\n"],
]) {
	const folder = `rulebook/pairs/${rule.id}/1/${side}/migrations`;
	fs.mkdirSync(folder, { recursive: true });
	fs.writeFileSync(`${folder}/0009_parcels.sql`, head + sql);
}
console.log(rule.id);
