// Every ban written by hand into the golangci-lint preset names, at the head of its text, a rule in force.
import assert from "node:assert/strict";
import { globSync, readFileSync } from "node:fs";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("..", import.meta.url));
const preset = readFileSync(new URL("../presets/golangci-lint/settings.yml", import.meta.url), "utf8");

const inForce = new Set(
	globSync("rulebook/**/rules/*.jsonl", { cwd: root })
		.flatMap((file) => readFileSync(root + file, "utf8").split("\n").filter(Boolean))
		.map((line) => JSON.parse(line))
		.filter((rule) => rule.status === "active" || rule.status === "trial")
		.map((rule) => rule.id),
);

const indent = (line) => line.length - line.trimStart().length;

// The items of every deny, forbid and blocked list, each as its lines. A list written on its key's own line is
// read by nothing here, so it is an item with no text.
function bans(settings) {
	const lines = settings.split("\n").filter((line) => !/^\s*(#|$)/.test(line));
	const found = [];
	for (let i = 0; i < lines.length; i++) {
		const list = /^\s*(?:deny|forbid|blocked):(.*)$/.exec(lines[i]);
		if (!list) continue;
		if (list[1].trim() !== "") found.push(lines[i].trim());
		for (let j = i + 1; j < lines.length && indent(lines[j]) > indent(lines[i]); ) {
			let end = j + 1;
			while (end < lines.length && indent(lines[end]) > indent(lines[j])) end++;
			found.push(lines.slice(j, end).join("\n"));
			j = end;
		}
	}
	return found;
}

// The bans whose text does not open with the id of a rule in force; more ids may follow, after commas.
function unexplained(settings) {
	return bans(settings).filter((ban) => {
		const text = /^\s*(?:desc|msg|reason): "?([a-z0-9., -]+):/m.exec(ban);
		return !text?.[1].split(", ").some((id) => inForce.has(id));
	});
}

test("every ban of the golangci-lint preset names a rule in force", () => {
	assert.ok(bans(preset).length > 0, "no ban was read from the preset");
	assert.deepEqual(unexplained(preset), []);
});

test("a ban that names no rule, or none in force, is found", () => {
	const rule = [...inForce][0];
	const planted = `deny:
  - pkg: a
    desc: "${rule}: held"
  - pkg: b
    desc: "no rule named"
  - pkg: c
    desc: "none.such.1: not in the book"
blocked:
  - module: d
    reason: less mature
forbid: [{ pattern: e }]
`;
	assert.deepEqual(
		unexplained(planted).map((ban) => /(?:pkg|module): (\w)|^forbid/.exec(ban)?.[1] ?? "inline"),
		["b", "c", "d", "inline"],
	);
});
