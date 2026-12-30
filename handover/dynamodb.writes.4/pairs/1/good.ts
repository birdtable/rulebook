export const save = async (item: Order) => {
  const found = await client.send(new GetCommand({ TableName: table, Key: { pk: item.pk } }));
  if (!found.Item)
    await client.send(new PutCommand({ TableName: table, Item: item, ConditionExpression: "attribute_not_exists(pk)" }));
};

export const overwrite = (item: Order) => client.send(new PutCommand({ TableName: table, Item: item }));

export const makeStore = (client: Client) => ({
  get: (pk: string) => client.send(new GetCommand({ TableName: table, Key: { pk } })),
  put: (item: Order) => client.send(new PutCommand({ TableName: table, Item: item })),
});
