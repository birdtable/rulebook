package access

func Apply(fs FS, next Policy) error {
	return fs.Write(sshPolicy, next.Bytes())
}
