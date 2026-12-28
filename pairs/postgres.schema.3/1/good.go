package store

func (s *Store) EnsureUser(email string) error {
	_, err := s.db.Exec("insert into users (email) values ($1) on conflict (email) do nothing", email)
	return err
}

func (s *Store) Touch(id int) error {
	var seen int
	if err := s.db.QueryRow("select seen from users where id = $1", id).Scan(&seen); err != nil {
		return err
	}
	_, err := s.db.Exec("update users set seen = $1 where id = $2", seen+1, id)
	return err
}
