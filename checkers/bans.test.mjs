// Every ban written by hand, into the golangci-lint preset or into an option of a rule's golangci-lint binding,
// names at the head of its text a rule in force. A rule
// on trial counts as in force, and where a ban names several rules, one in force is enough.
import assert from "node:assert/strict";
import { globSync, readFileSync } from "node:fs";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("..", import.meta.url));
const preset = readFileSync(new URL("../presets/golangci-lint/settings.yml", import.meta.url), "utf8");

const book = globSync("rulebook/**/rules/*.jsonl", { cwd: root })
	.flatMap((file) => readFileSync(root + file, "utf8").split("\n").filter(Boolean))
	.map((line) => JSON.parse(line));
const inForce = new Set(
	book.filter((rule) => rule.status === "active" || rule.status === "trial").map((rule) => rule.id),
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

// The bans whose text does not open with rule ids, separated by commas, of which at least one is in force.
function unexplained(settings) {
	return bans(settings).filter((ban) => {
		const text = /^\s*(?:desc|msg|reason): "?([a-z0-9., -]+):/m.exec(ban);
		return !text?.[1].split(", ").some((id) => inForce.has(id));
	});
}

// The items of every deny, forbid and blocked list in the options of the golangci-lint bindings.
const optionBans = (value) => {
	if (value === null || typeof value !== "object") return [];
	return Object.entries(value).flatMap(([key, held]) => (/^(deny|forbid|blocked)$/.test(key) ? [held].flat() : optionBans(held)));
};

// Those whose text does not open with rule ids of which at least one is in force.
const unexplainedOptions = (options) =>
	optionBans(options).filter((ban) => {
		const text = /^([a-z0-9., -]+):/.exec(ban.desc ?? ban.msg ?? ban.reason ?? "");
		return !text?.[1].split(", ").some((id) => inForce.has(id));
	});

test("every ban in an option of a golangci-lint binding names a rule active or on trial", () => {
	const options = book
		.flatMap((rule) => rule.bindings ?? [])
		.filter((binding) => binding.tool === "golangci-lint")
		.map((binding) => binding.options ?? {});
	assert.ok(options.flatMap(optionBans).length > 0, "no ban was read from the options");
	assert.deepEqual(options.flatMap(unexplainedOptions), []);
});

test("a ban in an option that names no rule in force is found", () => {
	const rule = [...inForce][0];
	const deny = [
		{ pkg: "a", desc: `${rule}: held` },
		{ pkg: "b", desc: "none.such.1: not in the book" },
	];
	assert.deepEqual(
		unexplainedOptions({ rules: { own: { deny } }, forbid: [{ pattern: "c" }] }).map((ban) => ban.pkg ?? ban.pattern),
		["b", "c"],
	);
});

test("every ban of the golangci-lint preset names a rule active or on trial, one of several being enough", () => {
	assert.ok(bans(preset).length > 0, "no ban was read from the preset");
	assert.deepEqual(unexplained(preset), []);
});

test("a ban that names no rule, or none in force, is found", () => {
	const rule = [...inForce][0];
	const proposed = book.find((each) => each.status === "proposed")?.id;
	assert.ok(proposed, "the book holds no proposed rule to plant");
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
  - module: f
    reason: "${proposed}: not yet in force"
forbid: [{ pattern: e }]
`;
	assert.deepEqual(
		unexplained(planted).map((ban) => /(?:pkg|module): (\w)|^forbid/.exec(ban)?.[1] ?? "inline"),
		["b", "c", "d", "f", "inline"],
	);
});
