package fixture_test

import (
	"net"
	"path/filepath"
	"testing"
)

func TestSocket(t *testing.T) {
	l, err := net.Listen("unix", filepath.Join(t.TempDir(), "d.sock"))
	if err != nil {
		t.Fatal(err)
	}
	defer l.Close()
}
