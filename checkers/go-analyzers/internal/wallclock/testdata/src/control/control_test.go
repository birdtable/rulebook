package control

import (
	"testing"
	"time"
)

func TestCountedWork(t *testing.T) {
	if n := Work(); n != 1 {
		t.Errorf("Work did %d steps, want 1", n)
	}
}

// The elapsed time is printed, and decides nothing.
func TestPrintsTheTime(t *testing.T) {
	start := time.Now()
	if n := Work(); n != 1 {
		t.Errorf("after %v, Work did %d steps", time.Since(start), n)
	}
}

func TestAMarkedWait(t *testing.T) {
	deadline := time.Now().Add(5 * time.Second)
	for Work() != 1 {
		//rulebook:allow tests.flakes.4 waits for the worker to start, not a budget
		if time.Now().After(deadline) {
			t.Fatal("the worker never started")
		}
	}
}

// A reading with no assertion behind it judges nothing.
func TestLogsTheTime(t *testing.T) {
	if time.Now().IsZero() {
		t.Log("the clock is unset")
	}
}

type recorder struct{ at time.Time }

func newRecorder(at time.Time) recorder { return recorder{at} }

func (recorder) count() int { return Work() }

// A time handed to the code under test is data: what comes back is no reading.
func TestHandsTheTimeToTheCode(t *testing.T) {
	rec := newRecorder(time.Now())
	if rec.count() != 1 {
		t.Errorf("count %d, want 1", rec.count())
	}
	if newRecorder(time.Now()).count() != 1 {
		t.Error("counted again")
	}
}
