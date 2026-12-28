export const totals = (db: Db) => db.selectFrom("orders").select("total").execute();
export const label = (user: User) => `Update ${user.name}`;
