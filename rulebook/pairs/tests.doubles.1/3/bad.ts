expect(db.query).toHaveBeenCalledWith("SELECT * FROM orders");
expect(pool.query).toHaveBeenNthCalledWith(1, "SELECT 1");
expect(client.query).toHaveBeenLastCalledWith("COMMIT");
