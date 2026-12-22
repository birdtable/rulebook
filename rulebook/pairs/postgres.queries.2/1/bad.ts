it("reads the total", async () => {
  const db = { query: async () => ({ rows: [{ total: 9007199254740993n }] }) };
  expect(await readTotal(db)).toBe(9007199254740993n);
});
