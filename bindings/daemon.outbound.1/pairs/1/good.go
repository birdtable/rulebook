package app

func run() {
	c := &http.Client{Timeout: limit, CheckRedirect: refuse}
	req.Header.Set("Authorization", token)
}
