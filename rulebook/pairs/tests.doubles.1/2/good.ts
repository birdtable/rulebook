const { Client } = await import("pg");
const db = new Client({ connectionString: process.env.DATABASE_URL });
