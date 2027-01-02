package term

// Banner asks for the background and then prints plain text.
func (r *Renderer) Banner() string {
	ctx, cancel := context.WithTimeout(r.ctx, queryWait)
	defer cancel()
	_ = queryBackground(ctx, r.tty)
	return "tool 1.2"
}
