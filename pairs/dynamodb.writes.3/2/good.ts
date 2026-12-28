// src/platform/dynamodb/write.ts: the toolkit package, exempt from the check by path
export const writeVersioned = (order: Order) =>
	client.send(new PutCommand({ TableName: table, Item: order, ConditionExpression: "version = :v" }));
