package probe

import (
	"net"
	"time"
)

// Up sends one echo request, which the network card answers.
func Up(host string, echo []byte) bool {
	conn, err := net.DialTimeout("ip4:icmp", host, time.Second)
	if err != nil {
		return false
	}
	_, err = conn.Write(echo)
	return err == nil && conn.Close() == nil
}
