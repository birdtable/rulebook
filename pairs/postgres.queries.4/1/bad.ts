try {
  await insertOrder(order);
} catch (err) {
  return { status: 500, body: { message: (err as Error).message } };
}
