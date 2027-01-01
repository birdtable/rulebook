import { Kysely, PostgresDialect } from "kysely";

export const db = new Kysely<DB>({ dialect: new PostgresDialect(options) });
