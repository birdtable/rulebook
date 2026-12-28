export async function cleanup(db: Db) {
  const n = await purge(db);
  await db.cleanupLog.insert({ n, at: new Date() });
}
