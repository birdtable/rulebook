package term

func (r *Renderer) background() Color {
	ctx, cancel := context.WithTimeout(r.ctx, queryWait)
	defer cancel()
	return queryBackground(ctx, r.tty)
}
