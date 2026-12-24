package plant

import "context"

type row struct{ id int }

type fakeStore struct{}

func (fakeStore) Name(id string) (string, error) { return "ada", nil } // want `fakeStore.Name is a fake that returns a constant`

func (*fakeStore) Rows(ctx context.Context, q string) []row { return []row{{id: 1}} } // want `fakeStore.Rows is a fake`

type StubClock struct{}

func (StubClock) Age(string) int { return 7 } // want `StubClock.Age is a fake`
