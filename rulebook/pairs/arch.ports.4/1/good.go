package core

import "path/filepath"

// UnitFile is where the unit of a service lies; the port says the folder.
func UnitFile(folder, name string) string { return filepath.Join(folder, name) }
