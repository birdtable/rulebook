export const save = async (item: Order) => {
  const found = await client.send(new GetCommand({ TableName: table, Key: { pk: item.pk } }));
  if (!found.Item) await client.send(new PutCommand({ TableName: table, Item: item }));
};
