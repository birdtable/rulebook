// src/orders/save.ts: outside the toolkit package
export const save = (order: Order) =>
	client.send(new PutCommand({ TableName: table, Item: order, ConditionExpression: "version = :v" }));
