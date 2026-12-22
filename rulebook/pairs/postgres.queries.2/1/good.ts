it("reads the total from Postgres", async () => {
  const db = await startPostgres();
  await db.query("INSERT INTO orders (total) VALUES (9007199254740993)");
  expect(await readTotal(db)).toBe(9007199254740993n);
});
