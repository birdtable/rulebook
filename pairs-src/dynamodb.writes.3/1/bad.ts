export const save = (order: Order) => new PutCommand({ TableName: table, Item: order });
