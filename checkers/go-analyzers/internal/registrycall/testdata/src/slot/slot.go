// Package slot holds a registry.
package slot

type Registry struct{ names []string }

func (r *Registry) Add(name string) { r.names = append(r.names, name) }

var checks Registry

// Register is the registry's own code, which is not judged.
func Register(name string) { checks.Add(name) }

// The registry's own package may use it.
func registerOwn() { Register("own") }
