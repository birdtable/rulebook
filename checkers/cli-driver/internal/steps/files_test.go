package steps

import (
	"io/fs"
	"os"
	"path/filepath"
	"testing"

	"github.com/birdtable/rulebook/checkers/cli-driver/internal/casefile"
)

func modeOf(t *testing.T, path string) fs.FileMode {
	t.Helper()
	info, err := os.Lstat(path)
	if err != nil {
		t.Fatal(err)
	}
	return info.Mode().Perm()
}

func TestTheFilesOfACaseHaveTheirContentAndMode(t *testing.T) {
	top := t.TempDir()
	files := []casefile.File{
		{Path: "config/shelf/config", Content: "colour = never\n"},
		{Path: "home/open", Mode: "666"},
		{Path: "work/closed", Content: "a note\n", Mode: "000"},
	}
	if err := place(top, files); err != nil {
		t.Fatal(err)
	}
	for i, want := range []fs.FileMode{0o600, 0o666, 0} {
		if got := modeOf(t, filepath.Join(top, files[i].Path)); got != want {
			t.Errorf("%s has the mode %o, want %o", files[i].Path, got, want)
		}
	}
	got, err := os.ReadFile(filepath.Join(top, "config", "shelf", "config"))
	if err != nil || string(got) != "colour = never\n" {
		t.Errorf("the config file holds %q, %v", got, err)
	}
}

func TestAFileNobodyCanReadIsReadableForAListingAlone(t *testing.T) {
	top := t.TempDir()
	files := []casefile.File{
		{Path: "work/closed", Mode: "200"}, {Path: "work/mended", Mode: "000"},
		{Path: "work/gone", Mode: "000"}, {Path: "work/linked", Mode: "000"},
	}
	if err := place(top, files); err != nil {
		t.Fatal(err)
	}
	// What a program may do to them between two listings.
	at := func(name string) string { return filepath.Join(top, "work", name) }
	outside := filepath.Join(t.TempDir(), "outside")
	if err := os.WriteFile(outside, nil, 0o600); err != nil {
		t.Fatal(err)
	}
	for _, err := range []error{
		os.Chmod(outside, 0o200), os.Chmod(at("mended"), 0o640),
		os.Remove(at("gone")), os.Remove(at("linked")), os.Symlink(outside, at("linked")),
	} {
		if err != nil {
			t.Fatal(err)
		}
	}
	restore, err := readable(top, files)
	if err != nil {
		t.Fatal(err)
	}
	check := func(when string, closed fs.FileMode) {
		t.Helper()
		for path, want := range map[string]fs.FileMode{at("closed"): closed, at("mended"): 0o640, outside: 0o200} {
			if got := modeOf(t, path); got != want {
				t.Errorf("%s, %s has the mode %o, want %o", when, path, got, want)
			}
		}
	}
	check("for the listing", 0o600)
	if err := restore(); err != nil {
		t.Fatal(err)
	}
	check("after it", 0o200)
}
