import { Pool } from "pg";

// The pool's test reads statement_timeout back with SHOW.
export const pool = new Pool({ max: 100, statement_timeout: 5000 });
