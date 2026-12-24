export const add = (Item: object) => new PutCommand({ TableName: "audit", Item });
