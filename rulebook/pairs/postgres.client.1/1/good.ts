import { Pool } from "pg";
import { findUser } from "../store/users";

test("finds a user", async () => {
  await findUser(new Pool({ connectionString: process.env.DATABASE_URL }), "1");
});
