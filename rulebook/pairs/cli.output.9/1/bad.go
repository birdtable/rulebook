package status

func disk(r Reader) Answer {
	free, _ := r.Free()
	return Answer{Free: free, OK: true}
}
