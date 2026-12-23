import { test } from "vitest";
test("reads a row", async () => {
  const db = await new GenericContainer("postgres:17.6").start();
  await read(db.getHost());
});
