await db.transaction(async (tx) => {
  await bus.publish(event);
});
