export async function issue(db: Db, user: string) {
  const token = randomToken();
  await db.tokens.put({ user, token });
  return token;
}
