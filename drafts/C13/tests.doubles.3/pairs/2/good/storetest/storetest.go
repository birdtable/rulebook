package storetest

import "testing"

type Store struct{}

func (Store) List() []string { return nil }

func Open(*testing.T) Store { return Store{} }
