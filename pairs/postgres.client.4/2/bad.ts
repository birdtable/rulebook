export async function move(db: Database) {
  await db.transaction(async (tx) => tx.insert(rows));
  await sql.begin(async (tx) => tx`select 1`);
  await manager.transaction("SERIALIZABLE", async (tx) => tx.insert(rows));
}
