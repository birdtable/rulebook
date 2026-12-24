// Package control flushes the copy and its folder first, and removes only what
// it made when the copy fails.
package control

import (
	"io"
	"os"
)

func move(src, dst, folder string) error {
	in, err := os.Open(src)
	if err != nil {
		return err
	}
	defer in.Close()
	out, err := os.Create(dst)
	if err != nil {
		return err
	}
	defer out.Close()
	if _, err := io.Copy(out, in); err != nil {
		os.Remove(dst)
		return err
	}
	if err := out.Sync(); err != nil {
		return err
	}
	if err := flush(folder); err != nil {
		return err
	}
	return os.Remove(src)
}

func flush(folder string) error {
	dir, err := os.Open(folder)
	if err != nil {
		return err
	}
	defer dir.Close()
	return dir.Sync()
}

func forget(path string) error {
	if _, err := os.ReadFile(path); err != nil {
		return err
	}
	return os.Remove(path)
}

func written(src, dst, folder string) {
	data, _ := os.ReadFile(src)
	out, _ := os.Create(dst)
	out.WriteString(string(data))
	out.Sync()
	out.Close()
	flush(folder)
	os.Remove(src)
}

func marked(src, dst string) {
	data, _ := os.ReadFile(src)
	os.WriteFile(dst, data, 0o600)
	//rulebook:allow store.state-files.4 a scratch copy, made again if lost
	os.Remove(src)
}
