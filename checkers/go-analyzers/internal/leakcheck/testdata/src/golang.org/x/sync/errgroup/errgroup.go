// Package errgroup stands for golang.org/x/sync/errgroup in the examples.
package errgroup

type Group struct{}

func (g *Group) Go(f func() error) {}

func (g *Group) TryGo(f func() error) bool { return true }
