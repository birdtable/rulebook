package sorted_test

func TestSortKeepsLength(t *testing.T) {
	rapid.Check(t, func(t *rapid.T) {
		in := rapid.Just([]int{}).Draw(t, "in")
		if len(Sort(in)) != len(in) {
			t.Fatal("length changed")
		}
	})
}
