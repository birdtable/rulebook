package status

func disk(r Reader) Answer {
	free, err := r.Free()
	if err != nil {
		return Answer{Free: nil, Reason: "the disk could not be read", OK: false}
	}
	return Answer{Free: &free, OK: true}
}
