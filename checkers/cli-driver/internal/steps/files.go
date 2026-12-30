package steps

import (
	"errors"
	"fmt"
	"io/fs"
	"os"
	"path"

	"github.com/birdtable/rulebook/checkers/cli-driver/internal/casefile"
)

// place writes the case's files beneath top, each with its mode. Nothing it writes leads out of top.
func place(top string, files []casefile.File) (err error) {
	root, err := os.OpenRoot(top)
	if err != nil {
		return err
	}
	defer func() { err = errors.Join(err, root.Close()) }()
	for _, f := range files {
		mode, err := f.Perm()
		if err != nil {
			return err
		}
		if err := root.MkdirAll(path.Dir(f.Path), 0o700); err != nil {
			return fmt.Errorf("files: %q: %w", f.Path, err)
		}
		// The mode is set after the write, as the umask takes bits from the one a file is made with.
		if err := root.WriteFile(f.Path, []byte(f.Content), 0o600); err != nil {
			return fmt.Errorf("files: %q: %w", f.Path, err)
		}
		if err := root.Chmod(f.Path, mode); err != nil {
			return fmt.Errorf("files: %q: %w", f.Path, err)
		}
	}
	return nil
}

// readable lets the owner read each of the case's files that has a mode without that, so that a listing can be made,
// and answers what gives each the mode it had. A path that is no file any more is left as the program made it.
func readable(top string, files []casefile.File) (restore func() error, err error) {
	root, err := os.OpenRoot(top)
	if err != nil {
		return nil, err
	}
	had := map[string]fs.FileMode{}
	restore = func() error {
		var failed error
		for name, mode := range had {
			failed = errors.Join(failed, root.Chmod(name, mode))
		}
		return errors.Join(failed, root.Close())
	}
	for _, f := range files {
		info, err := root.Lstat(f.Path)
		if errors.Is(err, fs.ErrNotExist) {
			continue
		}
		if err == nil && info.Mode().IsRegular() && info.Mode()&0o400 == 0 {
			if err = root.Chmod(f.Path, info.Mode()|0o400); err == nil {
				had[f.Path] = info.Mode()
			}
		}
		if err != nil {
			return nil, errors.Join(err, restore())
		}
	}
	return restore, nil
}
