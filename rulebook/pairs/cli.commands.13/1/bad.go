package sync

func show(p *Printer, tick <-chan time.Time) {
	for range tick {
		p.Spin()
	}
}
