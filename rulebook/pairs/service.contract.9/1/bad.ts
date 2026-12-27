router.get("/notes/:id", async (req, res) => {
  await db.notes.update(req.params.id, { seen: true });
  res.json(await db.notes.get(req.params.id));
});
