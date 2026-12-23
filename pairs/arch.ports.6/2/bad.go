package ledger

import "net/http"

// Rates asks the rate service.
func Rates(url string) (*http.Response, error) {
	return http.Get(url)
}
