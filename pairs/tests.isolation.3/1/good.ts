import { sharedDb } from "./helpers/db";

beforeAll(async () => {
  db = await sharedDb(); // started once, free port, own temp folder
});
