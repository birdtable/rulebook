// Package db is the storage.
package db

// Writer is the write handle.
type Writer struct{}

// Reader reads and cannot write.
type Reader struct{}

// Open opens storage for writing.
func Open() *Writer { return &Writer{} }

// Look opens storage for reading.
func Look() *Reader { return &Reader{} }

// The package that declares the handle may use it.
var own *Writer = Open()

// Default is a handle kept in a variable.
var Default Pool

// Pool hands out handles.
type Pool struct{}

// Take hands out the write handle.
func (Pool) Take() *Writer { return nil }
