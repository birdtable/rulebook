package access

func Apply(fs FS, s Sessions, next Policy) error {
	if !s.AdminSeenOver(next.Path, recent) {
		return errNoAdminSeen
	}
	if err := fs.Keep(sshPolicy); err != nil {
		return err
	}
	return fs.Write(sshPolicy, next.Bytes())
}
