export async function move(db: Database) {
  await withTransaction(db, async (tx) => tx.insert(rows));
  indexed.transaction("rows", "readonly");
  span.begin(name);
}
const payment = ledger.transaction(transactionId);
