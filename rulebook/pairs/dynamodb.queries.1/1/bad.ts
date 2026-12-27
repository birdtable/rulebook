export const all = (db: Db) => db.send(new ScanCommand({ TableName: "orders" }));
