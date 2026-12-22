export async function save(order: Order) {
  const found = await client.send(new GetCommand({ TableName: table, Key: keyOf(order) }));
  await writeVersioned(table, order, found.Item);
}
