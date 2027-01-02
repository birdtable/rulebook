package app

func TestRun(t *testing.T) {
	if time.Since(start) > time.Second {
		t.Fatal("slow")
	}
}
