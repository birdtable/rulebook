package door

var post = func(w http.ResponseWriter, req *http.Request) {
	io.ReadAll(req.Body)
}
