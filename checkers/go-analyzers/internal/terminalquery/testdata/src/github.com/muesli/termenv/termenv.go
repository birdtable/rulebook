package termenv

type Output struct{}

func (o *Output) HasDarkBackground() bool { return true }

func HasDarkBackground() bool { return true }
