package plant

type db struct{}

func (db) Query(sql string, args ...any) int { return 0 }
func (db) Exec(sql string, args ...any)      {}

func ensureUser(d db, email string) {
	if d.Query("select id from users where email = $1", email) == 0 {
		d.Exec("insert into users (email) values ($1)", email) // want `a select of users and then an insert into it`
	}
}

const findOrder = `
	SELECT o.id
	FROM public.orders o
	JOIN "Customers" c ON c.id = o.customer
	WHERE o.ref = $1`

func ensureBoth(d db, ref string) {
	d.Query(findOrder, ref)
	func() {
		d.Exec(`INSERT INTO orders (ref) VALUES ($1)`, ref)    // want `a select of orders and then an insert into it`
		d.Exec("insert into customers (ref) values ($1)", ref) // want `a select of customers and then an insert into it`
	}()
}
