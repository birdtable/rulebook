export const create = async (Item: object) => {
  await db.send(new PutCommand({ TableName: "orders", Item }));
};
