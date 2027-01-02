package app

func TestServe(t *testing.T) {
	net.Listen("tcp", "127.0.0.1:8080")
}
