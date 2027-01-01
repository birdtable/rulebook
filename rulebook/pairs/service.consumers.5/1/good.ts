const c = await pool.connect();
try {
  await work(c);
} finally {
  c.release();
}
