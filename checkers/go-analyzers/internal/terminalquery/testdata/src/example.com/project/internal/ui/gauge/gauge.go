// Package gauge lies below the render package.
package gauge

import "github.com/muesli/termenv"

// Dark asks as the gauge is drawn, and the library ends the wait.
func Dark() bool { return termenv.HasDarkBackground() }
