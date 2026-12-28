// Package testscript is a small stand-in, so that the example loads with no download.
package testscript

import "testing"

// Params says where the scripts are.
type Params struct{ Dir string }

// Run stands for the runner of scripts.
func Run(*testing.T, Params) {}
