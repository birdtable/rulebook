package plant

import (
	"context"
	"net"
	"net/http"
	"os"
	"testing"
)

const port = "127.0.0.1:8080"

type config struct{ Addr string }

func TestAFixedPort(t *testing.T) {
	l, err := net.Listen("tcp", "127.0.0.1:8080") // want `this test listens on "127.0.0.1:8080", an address it chooses`
	if err != nil {
		t.Fatal(err)
	}
	l.Close()
}

func TestAPortFromAConstant(t *testing.T) {
	_, _ = net.Listen("tcp", port) // want `listens on port`
}

func TestAPortFromAConfigField(t *testing.T) {
	c := config{Addr: ":0"}
	_, _ = net.Listen("tcp", c.Addr) // want `listens on c.Addr`
}

func TestAHostName(t *testing.T) {
	_, _ = net.Listen("tcp", "localhost:0") // want `listens on "localhost:0"`
}

func TestAListenConfig(t *testing.T) {
	var lc net.ListenConfig
	_, _ = lc.ListenPacket(context.Background(), "udp", ":5353") // want `listens on ":5353"`
}

func TestAFixedSocketPath(t *testing.T) {
	_, _ = net.Listen("unix", "/tmp/test.sock") // want `listens on "/tmp/test.sock"`
}

func TestASocketInTheSharedTemp(t *testing.T) {
	_, _ = net.Listen("unix", os.TempDir()+"/a.sock") // want `listens on os.TempDir\(\) \+ "/a.sock"`
}

func TestATCPAddr(t *testing.T) {
	_, _ = net.ListenTCP("tcp", &net.TCPAddr{Port: 9000}) // want `listens on &net.TCPAddr`
}

func TestAServer(t *testing.T) {
	_ = http.ListenAndServe(":80", nil) // want `listens on ":80"`
	s := &http.Server{Addr: ":8443"}    // want `listens on ":8443"`
	_ = s
}
