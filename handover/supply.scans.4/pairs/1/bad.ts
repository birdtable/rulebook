export const find = (id: string) => db.query(`SELECT * FROM orders WHERE id = '${id}'`);
