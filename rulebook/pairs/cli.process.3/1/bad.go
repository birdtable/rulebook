package plug

func call(bin string, req []byte) ([]byte, error) {
	c := exec.Command(bin)
	c.Stdin = bytes.NewReader(req)
	return c.Output()
}
