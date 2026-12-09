package plant

import "testing"

func TestCallsAndLogs(t *testing.T) { // want `TestCallsAndLogs has no route to an assertion`
	got := Double(2)
	t.Logf("got %d", got)
}

func TestSkipsOnly(t *testing.T) { // want `TestSkipsOnly has no route to an assertion`
	if Double(1) != 2 {
		t.Skip("not here")
	}
}

func TestSubtestThatOnlyLogs(t *testing.T) { // want `TestSubtestThatOnlyLogs has no route to an assertion`
	t.Run("logs", func(t *testing.T) { t.Log(Double(3)) })
}
