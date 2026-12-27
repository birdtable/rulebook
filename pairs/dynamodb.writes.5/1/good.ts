export async function session(db: Db, id: string, now: number) {
  const item = await db.get({ pk: id });
  return item && item.expiresAt > now ? item : undefined;
}
