export async function move(db: Db) {
  await withTransaction(db, async (tx) => tx.query("select begin_date from leases"));
  await db.query("do $$ begin perform 1; end $$");
  await db.query("begin again");
}
