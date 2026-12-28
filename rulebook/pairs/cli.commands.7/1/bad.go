package op

// Move moves the data.
func Move(s Store) error {
	if err := s.Copy(); err != nil {
		return err
	}
	return s.Repoint()
}
