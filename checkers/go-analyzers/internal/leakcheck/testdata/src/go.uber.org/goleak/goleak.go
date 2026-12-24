// Package goleak stands for go.uber.org/goleak in the examples.
package goleak

import "testing"

func VerifyTestMain(m *testing.M) { m.Run() }

func VerifyNone(t *testing.T) {}
