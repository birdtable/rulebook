// src/users/list.ts: outside the pool package
import { Pool } from "pg";

export const pool = new Pool({ max: 1 });
