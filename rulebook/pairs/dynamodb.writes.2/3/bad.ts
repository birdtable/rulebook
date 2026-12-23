export const move = async (Key: object, Item: object) => {
  await db.send(new DeleteCommand({ TableName: "orders", Key }));
  await db.send(new PutCommand({ TableName: "orders", Item }));
};
