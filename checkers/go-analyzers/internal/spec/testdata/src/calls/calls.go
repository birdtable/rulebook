package calls

func Send(to, name string) {}

func pair() (string, string) { return "a", "b" }

func run() {
	Send("a", "b")
	Send(pair()) // want `not judged: the arguments of calls.Send come from one call of several values`
}
