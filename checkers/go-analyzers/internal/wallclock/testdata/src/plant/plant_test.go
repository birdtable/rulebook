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

// A marker that names another rule does not count.
func TestAMarkerForAnotherRule(t *testing.T) {
	deadline := time.Now().Add(time.Second)
	//rulebook:allow tests.isolation.1 the deadline is what this test is about
	if time.Now().After(deadline) { // want `this assertion judges wall-clock time`
		t.Fatal("timed out")
	}
}

// A marker two lines above the assertion does not count.
func TestAMarkerTwoLinesAbove(t *testing.T) {
	deadline := time.Now().Add(time.Second)
	//rulebook:allow tests.flakes.4 the deadline is what this test is about
	Work()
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

func TestThroughAConversionAndABuiltin(t *testing.T) {
	start := time.Now()
	Work()
	ms := int64(time.Since(start))
	if ms > 5 { // want `this assertion judges wall-clock time`
		t.Error("slow")
	}
	if max(time.Since(start), time.Millisecond) > time.Second { // want `this assertion judges wall-clock time`
		t.Error("slow")
	}
}

func TestAYesOrNoOfAReading(t *testing.T) {
	start := time.Now()
	Work()
	if tooSlow(time.Since(start)) { // want `this assertion judges wall-clock time`
		t.Error("slow")
	}
}

func tooSlow(d time.Duration) bool { return d > time.Second }
