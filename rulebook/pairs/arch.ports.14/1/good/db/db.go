// Package db is the storage.
package db

// Store is what a page is read from.
type Store struct{}

// Title is the page's title.
func (*Store) Title() string { return "" }

// Open opens storage for writing.
func Open() *Store { return &Store{} }

// Look opens storage for reading.
func Look() *Store { return &Store{} }
