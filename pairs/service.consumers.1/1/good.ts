// The message's key is written in the transaction that changes the data, so a
// second delivery inserts nothing and changes nothing.
export async function onPaymentReceived(db: Db, message: Message): Promise<void> {
  await db.transaction(async (tx) => {
    const first = await tx.insertIfAbsent('processed_messages', { key: message.id });
    if (!first) return;
    await tx.addToBalance(message.account, message.amount);
  });
}
