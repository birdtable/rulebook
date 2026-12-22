package control

import "testing"

func TestErrorf(t *testing.T) {
	if got := Double(2); got != 4 {
		t.Errorf("Double(2) = %d, want 4", got)
	}
}

func TestFatalInASubtest(t *testing.T) {
	t.Run("two", func(t *testing.T) {
		if Double(2) != 4 {
			t.Fatal("Double(2) is not 4")
		}
	})
}

func TestHandsTToAHelper(t *testing.T) {
	equal(t, Double(3), 6)
}

func equal(t *testing.T, got, want int) {
	t.Helper()
	if got != want {
		t.Errorf("got %d, want %d", got, want)
	}
}

// helper is not a test: its name does not start with Test.
func helper() { _ = Double(1) }

// TestMain is not reported: it takes *testing.M.
func TestMain(m *testing.M) { m.Run() }
