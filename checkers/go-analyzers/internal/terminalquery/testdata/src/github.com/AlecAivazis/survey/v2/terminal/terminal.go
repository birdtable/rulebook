package terminal

type Cursor struct{}

func (c *Cursor) Location() (int, error) { return 0, nil }
