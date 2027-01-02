package core

import "example.com/project/internal/backends"

type stub struct{}

func (stub) Name() string { return "stub" }

func init() { backends.Register(stub{}) }
