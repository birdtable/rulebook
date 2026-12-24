import { Pool } from "pg";

export async function isolatedStore() {
  const schema = `t_${crypto.randomUUID().replaceAll("-", "")}`;
  const pool = new Pool({ options: `-c search_path=${schema}` });
  await pool.query(`create schema ${schema}`);
  return pool;
}
