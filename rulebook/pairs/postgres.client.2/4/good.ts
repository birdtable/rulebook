import { pool } from "@/platform/postgres";
import { getAuthToken } from "./session.js";

export const users = () => pool.query("select id from users");
export const header = () => ({ authorization: getAuthToken() });
