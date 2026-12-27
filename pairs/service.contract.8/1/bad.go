package orders_test

func TestCreateOrder(t *testing.T) {
	create(t, store, "key-1", order)
	requireOrders(t, store, 1)
}
