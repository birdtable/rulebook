package bootstrap

func Wrap(h http.Handler) http.Handler {
	return origin(authenticate(authorise(validate(h))))
}
