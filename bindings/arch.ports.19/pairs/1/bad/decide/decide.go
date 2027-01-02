package decide

import "example.com/project/peer"

// Line is what to show of a peer, and whether to call it again.
func Line(r peer.Report) (string, bool) {
	if r.Note == "" {
		return r.Note, true
	}
	return r.Note, false
}
