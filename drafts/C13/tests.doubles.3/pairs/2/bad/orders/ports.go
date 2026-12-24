package orders

type Store interface{ List() []string }

type Payments interface {
	Status(id string) string
	Charge(cents int) error
}
