import { sql } from "kysely";

export const priceOf = (id) => sql`select price from orders where id = ${id}`;
