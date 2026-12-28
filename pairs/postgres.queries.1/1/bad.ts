export const byColumn = (db: Db, column: string) => db.query("select " + column + " from orders");
