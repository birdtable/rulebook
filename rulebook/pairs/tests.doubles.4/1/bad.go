package store

type fakeStore struct{ rows map[string]string }

func (f *fakeStore) Name(id string) (string, error) { return "mail", nil }
