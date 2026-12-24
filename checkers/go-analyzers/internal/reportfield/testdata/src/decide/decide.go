package decide

import "peer"

func run(r *peer.Report, seen map[string]bool) string {
	if r.State == "up" {
		return r.Note
	}
	if r.Note == "" { // want `Note of a peer's report is for display`
		return ""
	}
	switch r.Note { // want `Note of a peer's report`
	}
	switch {
	case r.Note != "": // want `Note of a peer's report`
	}
	for r.Note != "" { // want `Note of a peer's report`
		break
	}
	_ = seen[r.Note]                  // want `Note of a peer's report`
	_ = map[string]bool{r.Note: true} // want `Note of a peer's report`
	return r.Note
}
