package orders_test

func TestCreateOrderReplays(t *testing.T) {
	first := create(t, store, "key-1", order)
	second := create(t, store, "key-1", order)
	requireSame(t, first, second)
	requireOrders(t, store, 1)
}
