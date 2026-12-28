package prompt

func confirmRemove(f Forms) (bool, error) {
	return f.Confirm("Remove the share?", AnsweredBy("--yes"))
}
