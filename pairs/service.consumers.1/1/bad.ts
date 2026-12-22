// The key is checked and written outside the change: two deliveries at once, or
// a crash between the writes, add the amount twice.
export async function onPaymentReceived(db: Db, message: Message): Promise<void> {
  if (await db.has('processed_messages', message.id)) return;
  await db.addToBalance(message.account, message.amount);
  await db.insert('processed_messages', { key: message.id });
}
