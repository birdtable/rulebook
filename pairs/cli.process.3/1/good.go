package plug

func call(ctx context.Context, r Runner, bin string, req Request) (Reply, error) {
	ctx, cancel := context.WithTimeout(ctx, limit)
	defer cancel()
	out, err := r.Run(ctx, bin, Env("PATH", "LANG"), req.Versioned(), MaxReply)
	if err != nil {
		return Reply{}, err
	}
	return decodeKnownVersion(out) // cleans the message
}
