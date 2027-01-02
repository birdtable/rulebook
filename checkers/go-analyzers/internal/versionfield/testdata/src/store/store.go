// Package store stands for a project's store.
package store

type File struct{}

func (File) Save(v any) {}

func Write(path string, v any) {}

func Put[T any](path string, v T) {}

// Cache writes files that carry no version; no flag names it.
func Cache(path string, v any) {}
