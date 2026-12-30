package app

func run() {
	for i := 0; i < 3; i++ {
		if err := send(); err == nil {
			return
		}
		time.Sleep(time.Second)
	}
}
