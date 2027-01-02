// Fills in the three rules `gragas rule new` has just written, names their places and writes their example
// pairs. Run by hosted-rules.sh, once. Prints a line for each of the three, in order: its id, or nothing where it
// could not be filled, and ends 1 then.
import fs from "node:fs";
import path from "node:path";

const arch = "rulebook/base/arch/rules/layers.jsonl";
const tests = "rulebook/base/tests/rules/isolation.jsonl";
const order = "id statement strength status origin files scopes tags reasoning sources relations pairs bindings".split(" ");

const find = (file, test) => {
	const lines = fs.readFileSync(file, "utf8").split("\n");
	const found = lines.flatMap((l, i) => (l && test(JSON.parse(l)) ? [i] : []));
	if (found.length !== 1) throw new Error(`${file}: ${found.length} lines found`);
	return { lines, i: found[0], rule: JSON.parse(lines[found[0]]) };
};
const binding = (id, entry) => {
	const { rule } = find(id.startsWith("arch.") ? arch : tests, (r) => r.id === id);
	const found = rule.bindings.find((b) => b.entry === entry);
	if (!found) throw new Error(entry);
	return found;
};

const alias = binding("arch.layers.10", "arch-layers-10-test-alias");
const container = binding("tests.isolation.3", "tests-isolation-3-own-container");
const containerJs = binding("tests.isolation.3", "tests-isolation-3-own-container-js");

const suffix = { typescript: "", tsx: "-tsx", javascript: "-js", bash: "-sh" };
// astGrep(id, slug, language, value, pair, pairPath, fills, misses, message, ignores)
const astGrep = (id, slug, language, value, pair, pairPath, fills, misses, message, ignores) => ({
	tool: "ast-grep",
	target: "source",
	entry: `${id.replaceAll(".", "-")}-${slug}${suffix[language]}`,
	value,
	severity: "error",
	rung: 1,
	run_point: "commit",
	pair,
	pair_path: pairPath,
	misses,
	fills,
	options: { files: null, language, ...(ignores ? { ignores } : {}), message: `${id}: ${message}` },
});

const js = ["**/*.ts", "**/*.tsx", "**/*.mts", "**/*.cts", "**/*.js", "**/*.jsx", "**/*.mjs", "**/*.cjs"];
const specs = "**/*.{test,spec,stories}.{ts,tsx,js,jsx}";
const testFolders = "**/{test,tests,__test__,__tests__,__mocks__,testdata}/**";

const rules = [
	{
		statement: "Import nothing by a relative path in a folder that the project keeps to its import alias.",
		file: arch,
		files: js,
		relates: ["arch.layers.5"],
		reasoning: {
			definition:
				"The project names the folders. In them, every import, re-export, require and dynamic import starts with an alias or a package name, never with ./ or ../. A project that names no folder is judged nowhere.",
			pros: ["A file that moves keeps its imports, and one form of path shows at a glance what a module reaches."],
			cons: [
				"It refuses the relative import of a neighbouring file in the same folder, which arch.layers.5 allows.",
				"It needs an alias that the type check, the tests and the bundler all resolve.",
			],
		},
		places: {
			"alias-only-folders": {
				example: ["src/core/**"],
				line: "The folders whose code imports through the project's alias alone.",
			},
		},
		bindings: (id) => {
			const value = { ...alias.value, regex: "^[\"']\\.\\.?(/|[\"'])" };
			const b = (language, pair, file) =>
				astGrep(id, "relative-import", language, value, pair, file, { "/files": "alias-only-folders" },
					"Reads an import, a re-export, a require and a dynamic import of a path written as a string that starts ./ or ../. A path built from parts and a mock's path are not seen.",
					"this folder imports through the project's alias, never by a relative path (rulebook base/arch, layers)");
			return [b("typescript", 1, "src/core/total.ts"), b("tsx", 2, "src/core/Total.tsx"), b("javascript", 3, "src/core/total.mjs")];
		},
		pairs: [
			{ "bad.ts": 'import { rate } from "./rate";\n\nexport const total = rate;\n', "good.ts": 'import { rate } from "@core/rate";\n\nexport const total = rate;\n' },
			{ "bad.tsx": 'import { rate } from "../rate";\n\nexport const Total = () => <span>{rate}</span>;\n', "good.tsx": 'import { rate } from "@core/rate";\n\nexport const Total = () => <span>{rate}</span>;\n' },
			{ "bad.mjs": 'export { rate } from "../rate.mjs";\n', "good.mjs": 'export { rate } from "#core/rate.mjs";\n' },
		],
	},
	{
		statement: "Take no database client in a request handler that the project names, and read and write through a repository.",
		file: arch,
		files: js,
		relates: ["arch.layers.1"],
		reasoning: {
			definition:
				"The project names its handlers, by folder or by file pattern. None of them imports a database client folder; a type import is allowed. A project that names none is judged nowhere.",
			pros: ["Queries stay in one layer, so a handler is tested without a database and a change of store touches no handler."],
			cons: ["A handler that only runs one read still needs a repository function for it."],
		},
		places: {
			"handler-folders": {
				example: ["src/handlers/**"],
				line: "The request handlers, which reach the database through a repository alone.",
			},
		},
		bindings: (id) => {
			const value = {
				...alias.value,
				regex: "^[\"']([^\"']*[/@#])?(database|db)/client(/[^\"']*|\\.[cm]?[jt]sx?)?[\"']$",
				not: { inside: { kind: "import_statement", regex: "^import type " } },
			};
			const b = (language, pair, file) =>
				astGrep(id, "database-client", language, value, pair, file, { "/files": "handler-folders" },
					"Reads an import, a re-export, a require and a dynamic import whose path holds database/client or db/client. A client under another name and one reached through a third file are not seen.",
					"a handler takes no database client, it goes through a repository (rulebook base/arch, layers)", [specs, testFolders]);
			return [b("typescript", 1, "src/handlers/orders.ts"), b("javascript", 2, "src/handlers/orders.js")];
		},
		pairs: [
			{
				"bad.ts": 'import { pool } from "@core/database/client";\n\nexport const handler = () => pool.query("select 1");\n',
				"good.ts": 'import type { Pool } from "@core/database/client";\nimport { listOrders } from "../repository/orders";\n\nexport const handler = (pool: Pool) => listOrders(pool);\n',
			},
			{
				"bad.js": 'const { pool } = require("../db/client");\n\nmodule.exports = () => pool.query("select 1");\n',
				"good.js": 'const { listOrders } = require("../repository/orders");\n\nmodule.exports = () => listOrders();\n',
			},
		],
	},
	{
		statement: "Start no container in a folder that the project names.",
		file: tests,
		files: ["**/*.ts", "**/*.mts", "**/*.cts", "**/*.js", "**/*.mjs", "**/*.cjs", "**/*.sh"],
		relates: ["tests.isolation.3"],
		reasoning: {
			definition:
				"The project names folders besides its test files, such as a folder of scripts, where a container is started only through the shared helper. A project that names none is judged nowhere.",
			pros: ["A container started on the side has a fixed port and no owner to remove it."],
			cons: ["A script that starts a local database for a developer has to go through the helper too, or stay out of the named folders."],
		},
		places: {
			"container-free-folders": {
				example: ["scripts/**"],
				line: "The folders besides test files where nothing starts a container of its own.",
			},
		},
		bindings: (id) => {
			const fills = { "/files": "container-free-folders", "/ignores/1": "store-helpers" };
			const misses =
				"A docker run, start, create or compose written in one string of a call that runs a program, docker as the program a spawn or execFile names with a list that begins with one of those words, and the DynamoDB Local image in a call. A command built from parts, a Makefile, a workflow or other YAML file and another container program are not seen. Every compose command is refused, down and ps too.";
			const message = "start no container here, use the shared helper (rulebook base/tests, isolation)";
			const b = (language, value, pair, file, words) =>
				astGrep(id, "own-container", language, value, pair, file, fills, words, message, ["**/testdata/**", null]);
			return [
				b("typescript", container.value, 1, "scripts/db.ts", misses),
				b("javascript", containerJs.value, 2, "scripts/local-db.mjs", misses),
				b("bash", { kind: "command", regex: "^docker\\s+(run|start|create|compose)\\b" }, 3, "scripts/local-db.sh",
					"Reads a line of a shell script that starts with docker run, start, create or compose, so sudo docker run and a variable set before it pass."),
			];
		},
		pairs: [
			{
				"bad.ts": 'import { execFileSync } from "node:child_process";\n\nexecFileSync("docker", ["run", "--detach", "postgres:17"]);\n',
				"good.ts": 'import { execFileSync } from "node:child_process";\n\nexecFileSync("docker", ["version"]);\n',
			},
			{
				"bad.mjs": 'import { execSync } from "node:child_process";\n\nexecSync("docker run --detach amazon/dynamodb-local:2.5.2");\n',
				"good.mjs": 'import { startLocalDatabase } from "./lib/local-database.mjs";\n\nawait startLocalDatabase();\n',
			},
			{ "bad.sh": "#!/bin/sh\ndocker compose up --detach\n", "good.sh": "#!/bin/sh\ndocker version\n" },
		],
	},
];

const fill = (spec) => {
	const { lines, i, rule } = find(spec.file, (r) => r.statement === spec.statement);
	const { id } = rule;
	Object.assign(rule, {
		files: spec.files,
		reasoning: spec.reasoning,
		relations: { relates: spec.relates },
		pairs: spec.pairs.map((_, n) => ({ number: n + 1, target: "source" })),
		bindings: spec.bindings(id),
	});
	const unknown = Object.keys(rule).filter((k) => !order.includes(k));
	if (unknown.length) throw new Error(`${id}: unknown keys ${unknown}`);
	lines[i] = JSON.stringify(Object.fromEntries(order.filter((k) => rule[k] !== undefined).map((k) => [k, rule[k]])));
	fs.writeFileSync(spec.file, lines.join("\n"));
	spec.pairs.forEach((files, n) => {
		const folder = path.join("rulebook/pairs", id, String(n + 1));
		fs.mkdirSync(folder, { recursive: true });
		for (const [name, text] of Object.entries(files)) fs.writeFileSync(path.join(folder, name), text);
	});
	for (const [place_id, place] of Object.entries(spec.places)) {
		fs.appendFileSync("rulebook/places.jsonl", `${JSON.stringify({ example: place.example, line: place.line, place_id, shape: "paths" })}\n`);
	}
	return id;
};

for (const spec of rules) {
	try {
		console.log(fill(spec));
	} catch (error) {
		console.error(`::error::not filled: ${spec.statement} ${error.message}`);
		console.log("");
		process.exitCode = 1;
	}
}
