package sorted_test

// The generator must be able to falsify this: not every list is already sorted.
func TestGeneratorReachesUnsortedLists(t *testing.T) {
	g := rapid.SliceOf(rapid.Int())
	for seed := range 200 {
		if !slices.IsSorted(g.Example(seed)) {
			return
		}
	}
	t.Fatal("the generator never made an unsorted list")
}
