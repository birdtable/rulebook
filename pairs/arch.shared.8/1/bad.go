package shared

import "os"

func Export(path string, data []byte) error {
	tmp, err := os.CreateTemp("", "export")
	if err != nil {
		return err
	}
	if _, err := tmp.Write(data); err != nil {
		return err
	}
	return os.Rename(tmp.Name(), path)
}
