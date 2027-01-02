package core

import "encoding/gob"

type stub struct{}

func (stub) Name() string { return "stub" }

func init() { gob.Register(stub{}) }
