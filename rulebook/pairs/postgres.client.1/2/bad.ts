import { sql } from "kysely";

export const priceOf = (id: string) => sql`select price from orders where id = ${id}`;
