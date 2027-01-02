package backends

type Backend interface{ Name() string }

var all []Backend

func Register(b Backend) { all = append(all, b) }
