package store

func (s *Store) EnsureUser(email string) error {
	_, err := s.db.Exec("insert into users (email) values ($1) on conflict (email) do nothing", email)
	return err
}
