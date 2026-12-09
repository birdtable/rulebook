package control

import (
	"net"
	"net/http"
	"path/filepath"
	"testing"
)

const any = "127.0.0.1:0"

func TestPortZero(t *testing.T) {
	l, err := net.Listen("tcp", "127.0.0.1:0")
	if err != nil {
		t.Fatal(err)
	}
	defer l.Close()
	_, _ = net.Listen("tcp", ":0")
	_, _ = net.Listen("tcp6", "[::1]:0")
	_, _ = net.Listen("tcp", any)
	addr := "127.0.0.1:0"
	_, _ = net.ListenPacket("udp", addr)
}

func TestATempSocket(t *testing.T) {
	sock := filepath.Join(t.TempDir(), "s.sock")
	_, _ = net.Listen("unix", sock)
	_, _ = net.ListenUnix("unix", &net.UnixAddr{Name: filepath.Join(t.TempDir(), "u.sock"), Net: "unix"})
}

func TestTheSystemsChoice(t *testing.T) {
	_, _ = net.ListenTCP("tcp", nil)
	_, _ = net.ListenTCP("tcp", &net.TCPAddr{IP: net.IPv4(127, 0, 0, 1)})
	_, _ = net.ListenUDP("udp", &net.UDPAddr{Port: 0})
	s := &http.Server{Addr: "127.0.0.1:0"}
	_ = s
	_ = &http.Server{Handler: http.NotFoundHandler()}
}
