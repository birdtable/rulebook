// Package fx is a small stand-in, so that the example loads with no download.
package fx

// App stands for an application.
type App struct{}

// New returns one.
func New() *App { return &App{} }
