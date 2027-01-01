import { Kysely, SqliteDialect } from "kysely";
import { pool } from "@/platform/postgres";

export const users = () => pool.query("select id from users");
export const cache = new Kysely<Cache>({ dialect: new SqliteDialect({ database }) });
