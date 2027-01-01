expect(db.query).toHaveBeenCalledTimes(1);
expect(mail.send).toHaveBeenCalledWith("a@example.com");
expect(await listOrders(db)).toEqual([]);
