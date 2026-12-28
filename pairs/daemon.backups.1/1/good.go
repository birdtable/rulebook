package backup

func nightly(t Tool, rec Record, d Data) error {
	c, err := t.Copy(d.Uploads)
	if err != nil {
		return err
	}
	if err := restoreSampleAndCompare(t, c); err != nil {
		return rec.Bad(c, err)
	}
	return rec.Good(c)
}
