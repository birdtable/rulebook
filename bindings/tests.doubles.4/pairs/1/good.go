package store

import "fmt"

type fakeStore struct{ rows map[string]string }

func (f *fakeStore) Name(id string) (string, error) {
	name, ok := f.rows[id]
	if !ok {
		return "", fmt.Errorf("unseeded call %q", id)
	}
	return name, nil
}
