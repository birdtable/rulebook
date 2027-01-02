export const rename = (id: string, name: string, revision: number) =>
  db.query("UPDATE orders SET name = $1, revision = revision + 1 WHERE id = $2 AND revision = $3", [name, id, revision]);
