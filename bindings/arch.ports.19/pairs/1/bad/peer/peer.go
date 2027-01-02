// Package peer is what another machine says of itself.
package peer

// Report is a peer's report: State may be decided on, Note is shown.
type Report struct{ State, Note string }
