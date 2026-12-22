export async function createOrder(order: Order) {
  await db.send(new PutCommand({ TableName, Item: order }));
}
