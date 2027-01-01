package probe

import (
	"net/http"
	"net/url"
)

// Up asks the target whether it answers.
func Up(client *http.Client, target *url.URL) (bool, error) {
	res, err := client.Do(&http.Request{Method: http.MethodPut, URL: target})
	if err != nil {
		return false, err
	}
	return res.StatusCode == http.StatusOK, res.Body.Close()
}
