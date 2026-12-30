package age

import (
	"testing"
	"time"
)

func TestAge(t *testing.T) {
	_ = Age(time.Date(2030, 1, 2, 0, 0, 0, 0, time.UTC))
}
