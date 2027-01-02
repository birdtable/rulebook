export const rename = (id: string, name: string, revision: number) =>
  compareAndSet("orders", { id, revision }, { name });
export const count = (id: string) => db.query("UPDATE orders SET views = views + 1 WHERE id = $1", [id]);
