package ledger

import "net/http"

func Fetch(url string) (*http.Request, error) {
	return http.NewRequest(http.MethodGet, url, nil)
}
