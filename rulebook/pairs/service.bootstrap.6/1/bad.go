package bootstrap

func Wrap(h http.Handler) http.Handler {
	return origin(validate(authenticate(authorise(h))))
}
