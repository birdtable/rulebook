package idle

func Work() {}

// A method named Go of another type starts nothing the analyzer knows of.
type trip struct{}

func (trip) Go(f func()) { f() }

func Travel() { trip{}.Go(Work) }
