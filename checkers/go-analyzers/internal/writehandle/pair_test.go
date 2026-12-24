package writehandle

import "testing"

func TestOneFlagAloneIsAnError(t *testing.T) {
	handle, writers = "db.Open", ""
	defer func() { handle = "" }()
	if _, err := run(nil); err == nil {
		t.Error("-writehandle.handle with no -writehandle.writers gives no error")
	}
}
