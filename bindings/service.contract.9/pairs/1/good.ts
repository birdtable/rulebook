app.get("/notes/:id", async (c) => {
  return c.json(await db.query("SELECT * FROM notes WHERE id = $1", [c.id]));
});
