package notify

func ping(url string) (*http.Response, error) {
	return http.Get(url)
}
