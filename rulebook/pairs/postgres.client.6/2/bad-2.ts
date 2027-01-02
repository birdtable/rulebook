export const rename = (id: string, name: string, version: number) =>
  db.updateTable("orders").set((eb) => ({ name, version: eb("version", "+", 1) })).where("id", "=", id).where("version", "=", version).execute();
