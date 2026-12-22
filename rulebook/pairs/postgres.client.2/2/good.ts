// src/platform/postgres/pool.ts: the pool package, exempt from the check by path
import { Pool } from "pg";

export const pool = new Pool({ max: 1 });
