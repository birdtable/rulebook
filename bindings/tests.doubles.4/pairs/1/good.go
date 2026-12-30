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

func (f *fakeStore) Has(id string) (string, bool) { return f.rows[id], true }

func (f *fakeStore) Seeded() (string, error) { return f.rows["a"], nil }
