app.get("/notes/:id", async (c) => {
  await db.query("UPDATE notes SET seen = 1 WHERE id = $1", [c.id]);
  return c.json(await read(c.id));
});
