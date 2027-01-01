export function answer(err: DbError) {
  switch (err.code) {
    case "23505":
      return conflict();
    default:
      throw err;
  }
}
