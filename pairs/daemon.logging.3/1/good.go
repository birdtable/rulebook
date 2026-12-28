package audit

func restart(s Services, log Logger, w io.Writer) {
	if err := s.Restart("web"); err != nil {
		log.Error("restart web", "err", err)
		fmt.Fprintln(w, "web did not restart; its log says why")
	}
}
