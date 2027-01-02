package app

func run() {
	retry.Do(send)
}
