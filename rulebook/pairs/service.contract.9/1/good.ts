router.get("/notes/:id", async (req, res) => {
  res.json(await db.notes.get(req.params.id));
});
