package door

func post(w http.ResponseWriter, r *http.Request) {
	r.Body = http.MaxBytesReader(w, r.Body, limit)
	io.ReadAll(r.Body)
}

func proxy(w http.ResponseWriter, r *http.Request) {
	resp, _ := client.Get(upstream)
	io.ReadAll(resp.Body)
}
