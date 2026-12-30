package door

func post(w http.ResponseWriter, r *http.Request) {
	io.ReadAll(r.Body)
}
