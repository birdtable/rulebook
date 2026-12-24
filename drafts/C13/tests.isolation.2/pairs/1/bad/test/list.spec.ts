import { Pool } from "pg";
import { expect, test } from "vitest";

const pool = new Pool();

test("lists nothing", async () => {
  expect((await pool.query("select 1 where false")).rows).toEqual([]);
});
