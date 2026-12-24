export function isTaken(err: DbError) {
  return err.code === "23505";
}
