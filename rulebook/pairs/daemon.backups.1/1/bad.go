package backup

func nightly(t Tool, d Data) error {
	return t.Copy(d.Uploads)
}
