package audit

func restart(s Services, w io.Writer) {
	if err := s.Restart("web"); err != nil {
		fmt.Fprintln(w, err)
	}
}
