package control

type db struct{}

func (db) Query(sql string, args ...any) int { return 0 }
func (db) Exec(sql string, args ...any)      {}

func upsert(d db, email string) {
	d.Query("select id from users where email = $1", email)
	d.Exec("insert into users (email) values ($1) ON CONFLICT (email) do nothing", email)
}

func audit(d db, id int) {
	d.Query("select id from users where id = $1", id)
	d.Exec("insert into audit_log (user_id) values ($1)", id)
}

func returning(d db, email string) {
	d.Query("insert into users (email) values ($1) returning id", email)
	d.Query("select id from users where email = $1", email)
}

func copyOver(d db) {
	d.Exec("insert into archive select * from orders")
}

func seeded(d db, id int) {
	d.Query("select id from users where id = $1", id)
	//rulebook:allow postgres.schema.3 one writer, at install
	d.Exec("insert into users (id) values ($1)", id)
}
