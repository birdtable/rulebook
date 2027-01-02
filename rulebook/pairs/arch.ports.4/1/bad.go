package core

import "path/filepath"

// UnitFile is where the unit of a service lies.
func UnitFile(name string) string { return filepath.Join("/etc/systemd/system", name) }
