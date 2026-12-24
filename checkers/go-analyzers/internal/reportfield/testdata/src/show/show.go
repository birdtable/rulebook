// Package show is not of the deciding layer.
package show

import "peer"

func run(r peer.Report) {
	if r.Note != "" {
		println(r.Note)
	}
}
