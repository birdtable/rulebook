package prompt

func removeFlags(c Command) {
	c.Bool("--force")
}

func confirmRemove(f Forms) (bool, error) {
	return f.Confirm("Remove the share?", AnsweredBy("--yes"))
}
