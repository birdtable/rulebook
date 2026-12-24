package docs_test

import (
	"testing"

	"example.test/shop/guidetest"
)

// guidetest.Run runs each numbered step's block and fails on a step that has none.
func TestInstall(t *testing.T) { guidetest.Run(t, "install.md") }
