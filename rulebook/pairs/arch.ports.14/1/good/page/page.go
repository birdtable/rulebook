// Package page reads storage.
package page

import "example.com/project/db"

func Show() string {
	return db.Look().Title()
}
