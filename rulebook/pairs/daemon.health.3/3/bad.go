package probe

import (
	"net"
	"time"
)

// Up opens a session to the service port, which wakes the disk.
func Up(host string) bool {
	conn, err := net.DialTimeout("tcp", net.JoinHostPort(host, "22"), time.Second)
	if err != nil {
		return false
	}
	return conn.Close() == nil
}
