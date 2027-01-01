package core

// Machine is what the core is given: the port, or nil where there is none.
type Machine struct {
	Services Services
}

// Services lists services.
type Services interface{ List() []string }
