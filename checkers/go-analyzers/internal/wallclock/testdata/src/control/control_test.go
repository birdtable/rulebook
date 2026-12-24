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
	if rec.count() < 1 {
		t.Errorf("count %d, want 1", rec.count())
	}
	if newRecorder(time.Now()).count() < 1 {
		t.Error("counted again")
	}
}

func (recorder) allow(time.Time) bool { return Work() == 1 }

func (r recorder) when() time.Time { return r.at }

func TestAYesOrNoCallTakesATime(t *testing.T) {
	ok := newRecorder(time.Time{}).allow(time.Now())
	if !ok {
		t.Error("not allowed")
	}
}

func TestAHelperTakesATime(t *testing.T) {
	now := time.Now()
	sameTime(t, newRecorder(now).when(), now)
}

func sameTime(t *testing.T, got, want time.Time) {
	t.Helper()
	if !got.Equal(want) {
		t.Errorf("got %v, want %v", got, want)
	}
}

func TestTimesComparedWithAnOperator(t *testing.T) {
	now := time.Now()
	if got := newRecorder(now).when(); got != now {
		t.Errorf("got %v", got)
	}
}

func TestTimesComparedWithEqual(t *testing.T) {
	now := time.Now()
	if got := newRecorder(now).when(); !got.Equal(now) {
		t.Errorf("got %v", got)
	}
}

func TestATimeInALiteral(t *testing.T) {
	rec := &recorder{at: time.Now()}
	if rec.count() < 1 {
		t.Error("not counted")
	}
}

func TestAWantedValueHoldsATime(t *testing.T) {
	now := time.Now()
	want := recorder{at: now}
	sameRecorder(t, want, newRecorder(now))
}

func sameRecorder(t *testing.T, want, got recorder) {
	t.Helper()
	if got != want {
		t.Errorf("got %v, want %v", got, want)
	}
}

func TestNumbersComparedForSameness(t *testing.T) {
	now := time.Now()
	if got := newRecorder(now).when().Unix(); got != now.Unix() {
		t.Errorf("got %v", got)
	}
}
