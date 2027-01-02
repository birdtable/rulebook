const c = await pool.connect();
await work(c);
c.release();
