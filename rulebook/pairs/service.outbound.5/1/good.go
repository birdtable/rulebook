package client

func (c *Client) Do(ctx context.Context, req *http.Request) (*http.Response, error) {
	req = req.WithContext(ctx)
	req.Header.Set("traceparent", trace.Parent(ctx))
	return c.http.Do(req)
}
