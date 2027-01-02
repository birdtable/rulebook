package probe

import (
	"net/http"
	"net/url"
)

// Up asks the target whether it answers.
func Up(client *http.Client, target string) (bool, error) {
	res, err := client.PostForm(target, url.Values{"check": {"1"}})
	if err != nil {
		return false, err
	}
	return res.StatusCode == http.StatusOK, res.Body.Close()
}
