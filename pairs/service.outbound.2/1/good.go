package notify

var client = &http.Client{Timeout: 10 * time.Second}

func ping(url string) (*http.Response, error) {
	return client.Get(url)
}
