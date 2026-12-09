package plant

import (
	"testing"
	"time"
)

func TestFastEnough(t *testing.T) {
	start := time.Now()
	Work()
	if time.Since(start) > time.Second { // want `this assertion judges wall-clock time`
		t.Fatal("too slow")
	}
}

func TestThroughAVariable(t *testing.T) {
	start := time.Now()
	Work()
	elapsed := time.Since(start)
	budget := elapsed * 2
	if budget > time.Second { // want `this assertion judges wall-clock time`
		t.Errorf("budget %v", budget)
	}
}

func TestAHelperJudgesIt(t *testing.T) {
	start := time.Now()
	Work()
	under(t, time.Since(start), time.Second) // want `this assertion judges wall-clock time`
}

// A marker with no reason does not count.
func TestAMarkerWithNoReason(t *testing.T) {
	deadline := time.Now().Add(time.Second)
	//rulebook:allow tests.flakes.4
	if time.Now().After(deadline) { // want `this assertion judges wall-clock time`
		t.Fatal("timed out")
	}
}

func under(t *testing.T, d, limit time.Duration) {
	t.Helper()
	if d > limit {
		t.Errorf("%v over %v", d, limit)
	}
}
