await db.transaction(async (tx) => {
  await outbox.write(tx, event);
});
await db.transaction(async (tx) => {
  await outbox.publish(tx, event);
});
