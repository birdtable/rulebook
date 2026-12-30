import { Linter } from "eslint";
import { expect, test } from "vitest";
import { plugin } from "../src/plugin/index.ts";

// An empty list that leaves a rule nothing to judge is refused with the config.
test("an empty list of calls, states or globals is no config", () => {
  const lists = [["known-message-keys", "calls"], ["owned-events", "calls"], ["registered-events", "calls"], ["story-states", "states"], ["runtime-globals", "globals"]] as const;
  for (const [name, option] of lists) {
    const rules = { [`rulebook/${name}`]: ["error" as const, { [option]: [] }] };
    const run = () => new Linter().verify("1;", [{ plugins: { rulebook: plugin }, rules: rules as never }]);
    expect(run, name).toThrow(/fewer than 1 items/);
  }
});
