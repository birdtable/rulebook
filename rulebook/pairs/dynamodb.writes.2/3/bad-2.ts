export const read = (Key: object) => db.send(new GetCommand({ TableName: "orders", Key }));
export const list = () => db.send(new QueryCommand({ TableName: "orders" }));
