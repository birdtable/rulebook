// Package keep moves a file.
package keep

import "os"

func Move(source, copied, folder string) error {
	data, err := os.ReadFile(source)
	if err != nil {
		return err
	}
	if err := write(copied, data); err != nil {
		return err
	}
	if err := flush(folder); err != nil {
		return err
	}
	return os.Remove(source)
}

func write(path string, data []byte) error {
	out, err := os.Create(path)
	if err != nil {
		return err
	}
	defer out.Close()
	if _, err := out.Write(data); err != nil {
		return err
	}
	return out.Sync()
}

func flush(folder string) error {
	dir, err := os.Open(folder)
	if err != nil {
		return err
	}
	defer dir.Close()
	return dir.Sync()
}
