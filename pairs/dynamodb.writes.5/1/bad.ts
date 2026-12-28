export async function session(db: Db, id: string) {
  return db.get({ pk: id });
}
