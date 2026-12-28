package sync

func show(p *Printer, done <-chan Item) {
	for it := range done {
		p.Advance(it.Name)
	}
}
