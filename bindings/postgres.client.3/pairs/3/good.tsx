import { Pool } from "pg";

export const db = new Pool({ max: 5, statement_timeout: 5000, idle_in_transaction_session_timeout: 10000 });
