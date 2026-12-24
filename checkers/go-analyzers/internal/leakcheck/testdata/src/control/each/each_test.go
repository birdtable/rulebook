package each

import (
	"testing"

	leak "go.uber.org/goleak"
)

func TestStart(t *testing.T) {
	defer leak.VerifyNone(t)
	Start()
}
