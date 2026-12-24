package store

func (s *Store) EnsureUser(email string) error {
	row := s.db.QueryRow("select id from users where email = $1", email)
	var id int
	if err := row.Scan(&id); err == nil {
		return nil
	}
	_, err := s.db.Exec("insert into users (email) values ($1)", email)
	return err
}
