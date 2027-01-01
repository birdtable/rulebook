import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { pool } from "@/platform/postgres";

export const users = () => pool.query("select id from users");
export const tools = new Client({ name: "tools", version: "1.0.0" });
