package prompt

func removeFlags(c Command) {
	c.Bool("--yes")
}

func confirmRemove(f Forms) (bool, error) {
	return f.Confirm("Remove the share?", AnsweredBy("--yes"))
}
