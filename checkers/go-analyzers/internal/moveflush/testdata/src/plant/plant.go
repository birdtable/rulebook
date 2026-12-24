// Package plant removes a source before its copy is safe.
package plant

import (
	"io"
	"os"
)

func bare(src, dst string) error {
	data, err := os.ReadFile(src)
	if err != nil {
		return err
	}
	if err := os.WriteFile(dst, data, 0o600); err != nil {
		return err
	}
	return os.Remove(src) // want `before the copy and its folder is flushed`
}

func fileOnly(src, dst string) error {
	if err := copyFile(src, dst); err != nil {
		return err
	}
	return os.Remove(src) // want `before the copy's folder is flushed`
}

func copyFile(from, to string) error {
	in, err := os.Open(from)
	if err != nil {
		return err
	}
	defer in.Close()
	out, err := os.Create(to)
	if err != nil {
		return err
	}
	defer out.Close()
	if _, err := io.Copy(out, in); err != nil {
		return err
	}
	return out.Sync()
}

func written(src, dst string) {
	data, _ := os.ReadFile(src)
	out, _ := os.Create(dst)
	out.Write(data)
	out.Close()
	os.Remove(src) // want `before the copy and its folder is flushed`
}

func late(src, dst string) {
	defer os.Remove(src) // want `before the copy and its folder is flushed`
	data, _ := os.ReadFile(src)
	os.WriteFile(dst, data, 0o600)
}

func folderAlone(src, dst, folder string) {
	data, _ := os.ReadFile(src)
	os.WriteFile(dst, data, 0o600)
	dir, _ := os.Open(folder)
	dir.Sync()
	os.Remove(src) // want `before the copy is flushed`
}

var inCallback = func(src, dst string) {
	data, _ := os.ReadFile(src)
	os.WriteFile(dst, data, 0o600)
	os.Remove(src) // want `before the copy and its folder is flushed`
}
