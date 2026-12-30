// Package catalogue reads a project's committed access catalogue: every route and whether it is public.
package catalogue

import (
	"context"
	"crypto/sha256"
	"errors"
	"fmt"
	"os"
	"path/filepath"

	"github.com/birdtable/rulebook/checkers/test-records/internal/input"
)

// Source is how a config names one: Catalogue is the committed file, and List prints {"routes": [...], "public": [...]}
// from it, each a method, a space and a route.
type Source struct {
	Catalogue string   `json:"catalogue"`
	List      []string `json:"list"`
}

// Item is the record's catalogue item.
type Item struct {
	Item   string   `json:"item"`
	Path   string   `json:"path"`
	Digest string   `json:"digest"`
	Routes []string `json:"routes"`
	Public []string `json:"public"`
}

// Read reads the committed catalogue.
func (s Source) Read(ctx context.Context) (Item, error) {
	out := Item{Item: "catalogue", Path: s.Catalogue}
	if !filepath.IsLocal(s.Catalogue) {
		return out, fmt.Errorf("catalogue %q is not a path below this folder", s.Catalogue)
	}
	data, err := os.ReadFile(s.Catalogue)
	if err != nil {
		return out, err
	}
	out.Digest = fmt.Sprintf("sha256:%x", sha256.Sum256(data))
	got, err := input.Answer[struct {
		Routes []string `json:"routes"`
		Public []string `json:"public"`
	}](ctx, s.List)
	if err != nil {
		return out, err
	}
	if got.Routes == nil || got.Public == nil {
		return out, errors.New("list gives routes and public, each a list")
	}
	out.Routes, out.Public = got.Routes, got.Public
	return out, nil
}
