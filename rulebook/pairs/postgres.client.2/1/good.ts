import { pool } from "@/platform/postgres";

export const users = () => pool.query("select id from users");
