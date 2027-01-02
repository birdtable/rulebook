package control

import "store"

type hours struct {
	Version int
	Rows    []string
}

type schemaVersion struct{ SchemaVersion int }

type apiVersion struct{ APIVersion string }

type tagged struct {
	Number int `json:"schema_version"`
}

type format struct {
	Format int `json:"format"`
}

type header struct{ Version int }

type embeds struct {
	header
	Rows []string
}

type embedsPointer struct{ *header }

type holds struct {
	Header header
	Rows   []string
}

// own writes its own text, and that is not read.
type own struct{ rows []string }

func (own) MarshalJSON() ([]byte, error) { return nil, nil }

type ownByPointer struct{ rows []string }

func (*ownByPointer) MarshalText() ([]byte, error) { return nil, nil }

type cache struct{ Rows []string }

func run(f store.File, v any, raw []byte, list []cache, byName map[string]cache) {
	store.Write("a", hours{})
	store.Write("a", &hours{})
	store.Write("a", schemaVersion{})
	store.Write("a", apiVersion{})
	store.Write("a", tagged{})
	store.Write("a", format{})
	store.Write("a", embeds{})
	store.Write("a", embedsPointer{})
	store.Write("a", holds{})
	store.Write("a", own{})
	store.Write("a", ownByPointer{})
	store.Write("a", struct {
		V int `json:"v"`
	}{1})
	f.Save(hours{})
	store.Put("a", hours{})

	// None of these types is judged.
	store.Write("a", v)
	store.Write("a", raw)
	store.Write("a", list)
	store.Write("a", byName)
	store.Write("a", nil)

	// No flag names this function.
	store.Cache("a", cache{})
}
