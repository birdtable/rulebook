package app

func start(f func()) {
	go f()
}
