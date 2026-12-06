package ledger

import "net/http"

func Get(url string) (*http.Request, error) {
	return http.NewRequest(http.MethodGet, url, nil)
}
