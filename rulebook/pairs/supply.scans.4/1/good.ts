export const find = (id: string) => db.query("SELECT * FROM orders WHERE id = $1", [id]);
export const all = () => db.query(`SELECT * FROM ${ORDERS_TABLE}`);
