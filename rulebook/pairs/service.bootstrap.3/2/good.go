package store

import "example.com/app/internal/toolkit"

func taken(err error) bool { return toolkit.IsDuplicate(err) }
