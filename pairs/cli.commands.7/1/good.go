package op

// Move resumes from the mark: run again, it skips what is copied.
func Move(s Store) error {
	if !s.Marked(copied) {
		if err := s.Copy(); err != nil {
			return err
		}
		s.Mark(copied)
	}
	return s.Repoint()
}
