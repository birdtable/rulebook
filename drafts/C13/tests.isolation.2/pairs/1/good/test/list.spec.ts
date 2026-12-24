import { Agent } from "node:http";
import { expect, test } from "vitest";
import { isolatedStore } from "./support/store";

const agent = new Agent();

test("lists nothing", async () => {
  const store = await isolatedStore();
  expect((await store.query("select 1 where false")).rows).toEqual([]);
  agent.destroy();
});
