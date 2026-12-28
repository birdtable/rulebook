package probe

// Up opens a session to the service port, which wakes the disk.
func Up(d Dialer, host string) bool {
	_, err := d.Dial("tcp", host+":22")
	return err == nil
}
