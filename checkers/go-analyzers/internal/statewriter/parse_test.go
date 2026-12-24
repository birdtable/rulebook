package statewriter

import (
	"strings"
	"testing"
)

func TestParseRefuses(t *testing.T) {
	t.Parallel()
	for flag, says := range map[string]string{
		"paths.Ledger":                  "is not import/path.Func@writer/package",
		"paths.Ledger@a,paths.Ledger@b": "is given two writers",
	} {
		if _, err := parse(flag); err == nil || !strings.Contains(err.Error(), says) {
			t.Errorf("parse(%q) gives %v, want %q", flag, err, says)
		}
	}
}
