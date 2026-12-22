package ledger

import "errors"

var ErrNotBuilt = errors.New("export is not built yet")

func Export() error { return ErrNotBuilt }
