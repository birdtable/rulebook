// Package gomock is a small stand-in, so that the example loads with no download.
package gomock

import "testing"

// Controller stands for the controller of mocks.
type Controller struct{}

// NewController returns one.
func NewController(*testing.T) *Controller { return &Controller{} }

// Finish ends it.
func (*Controller) Finish() {}
