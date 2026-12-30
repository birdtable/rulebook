package door

func (s *Server) post(w http.ResponseWriter, r *http.Request) {
	json.NewDecoder(r.Body).Decode(&v)
}
