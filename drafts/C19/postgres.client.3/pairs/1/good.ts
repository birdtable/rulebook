import { Pool } from "pg";

// 5 concurrent functions of 2 connections: 10, under the cluster's limit of 100.
// The pool's test reads statement_timeout back with SHOW.
export const pool = new Pool({ max: 2, statement_timeout: 5000 });
