export function quote(req: Request): Promise<Response> {
  return fetch("https://prices.example/quote", {
    headers: { authorization: req.headers.get("authorization") ?? "" },
  });
}
