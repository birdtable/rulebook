import assert from "node:assert";
import { stepsOf, without } from "./ci.mjs";

const text = [
  "on: [push, pull_request]", "permissions:", "  contents: read", "jobs:", "  gragas:", "    runs-on: ubuntu-latest", "    steps:",
  "      - uses: actions/checkout@3d3c42e5aac5ba805825da76410c181273ba90b1 # v7.0.1", "        with:",
  "          fetch-depth: 0", "          persist-credentials: false",
  '      - name: "golangci-lint"', "        if: ${{ !cancelled() }}", "        run: |", "          golangci-lint run",
  "      - name: gragas check", "        if: ${{ !cancelled() }}", "        env:",
  "          GRAGAS_BASE_REF: origin/${{ github.event.repository.default_branch }}", "        run: |", "          gragas check",
  "      - name: where a red tool's reason is", "        if: ${{ failure() }}", "        run: |", "          echo 'why'", "",
].join("\n");
const steps = stepsOf(text);
assert.deepEqual(steps.map((s) => s.name ?? "uses"), ["uses", "golangci-lint", "gragas check", "where a red tool's reason is"]);
assert.deepEqual(steps[1].run, ["golangci-lint run"]);
assert.ok(steps[2].env.GRAGAS_BASE_REF.startsWith("origin/${{"));
assert.deepEqual(stepsOf(without(text, "golangci-lint")).map((s) => s.name ?? "uses"), ["uses", "gragas check", "where a red tool's reason is"]);
assert.equal(without(text, "eslint"), null);
assert.throws(() => stepsOf(text.replace("        run: |", "        shell: sh")));
const gap = text.replace("          golangci-lint run", "          golangci-lint run\n\n          echo done");
assert.deepEqual(stepsOf(gap)[1].run, ["golangci-lint run", "", "echo done"]);
assert.deepEqual(stepsOf(without(gap, "golangci-lint")), stepsOf(without(text, "golangci-lint")).map((s, i) => ({ ...s, at: stepsOf(without(gap, "golangci-lint"))[i].at })));
assert.equal(without(text, "golangci-lint"), without(gap, "golangci-lint"));
assert.deepEqual(stepsOf(without(text, "where a red tool's reason is")).map((s) => s.name ?? "uses"), ["uses", "golangci-lint", "gragas check"]);
console.log("parser ok");
