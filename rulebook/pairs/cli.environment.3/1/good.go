package term

// Banner asks for the background and paints the text for it.
func (r *Renderer) Banner() string {
	ctx, cancel := context.WithTimeout(r.ctx, queryWait)
	defer cancel()
	return r.paint("tool 1.2", queryBackground(ctx, r.tty))
}
