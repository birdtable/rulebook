export async function issue(db: Db, user: string) {
  const token = randomToken();
  await db.tokens.put({ user, hash: sha256(token) });
  return token; // shown this once
}
