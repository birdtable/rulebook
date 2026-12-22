export async function save(order: Order) {
  await client.send(new PutCommand({ TableName: table, Item: order }));
}
