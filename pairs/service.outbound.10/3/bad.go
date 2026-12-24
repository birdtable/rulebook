package ledger

import "net/http"

func forward(out, in *http.Request) {
	out.Header.Set("Authorization", in.Header.Get("Authorization"))
}
