export const found = (db: Db, id: string) => db.query(`delete from orders where id = ${id}`);
