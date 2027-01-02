package app

func TestRun(t *testing.T) {
	if counted != 3 {
		t.Fatal(counted)
	}
}
