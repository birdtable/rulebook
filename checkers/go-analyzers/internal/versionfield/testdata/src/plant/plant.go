package plant

import "store"

type hours struct{ Rows []string }

type hidden struct {
	version int
	Rows    []string
}

type dropped struct {
	Version int `json:"-"`
	Rows    []string
}

// A rate is no version, and nor is a word that ends like one.
type rates struct {
	Conversion   float64
	Conversions  int
	FormatOfDate string
}

type versionedRow struct{ Version int }

// The rows carry a version and the file does not.
type rows struct{ Rows []versionedRow }

type deep struct {
	A struct{ B struct{ Version int } }
}

type loop struct{ Next *loop }

func run(h hours, f store.File) {
	store.Write("a", h)                  // want `the stored type hours has no version field`
	store.Write("a", &h)                 // want `the stored type hours has no version field`
	store.Write("a", struct{ N int }{1}) // want `has no version field`
	store.Write("a", hidden{})           // want `the stored type hidden has no version field`
	store.Write("a", dropped{})          // want `the stored type dropped has no version field`
	store.Write("a", rates{})            // want `the stored type rates has no version field`
	store.Write("a", rows{})             // want `the stored type rows has no version field`
	store.Write("a", deep{})             // want `the stored type deep has no version field`
	store.Write("a", loop{})             // want `the stored type loop has no version field`
	f.Save(h)                            // want `the stored type hours has no version field`
	store.Put("a", h)                    // want `the stored type hours has no version field`
	store.Put[hours]("a", h)             // want `the stored type hours has no version field`
	store.Write(both())                  // want `not judged`
}

func both() (string, hours) { return "a", hours{} }
