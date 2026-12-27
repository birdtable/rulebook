package fixture_test

import (
	"net"
	"os"
	"path/filepath"
	"testing"

	"example.com/site/testenv"
)

func TestSocket(t *testing.T) {
	dir := testenv.ShortDir(t)
	l, err := net.Listen("unix", filepath.Join(dir, "d.sock"))
	if err != nil {
		t.Fatal(err)
	}
	defer l.Close()
	data := filepath.Join(t.TempDir(), "data")
	if _, err := os.Stat(data); err == nil {
		t.Fatal("present")
	}
	n, err := net.Listen("tcp", "127.0.0.1:0")
	if err != nil {
		t.Fatal(err)
	}
	defer n.Close()
}
