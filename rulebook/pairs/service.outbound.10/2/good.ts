declare function exchange(token: string): Promise<string>;

export function quote(priceToken: string): Promise<Response> {
  return fetch("https://prices.example/quote", {
    headers: { authorization: `Bearer ${priceToken}` },
  });
}

export async function quoteOnBehalf(req: Request): Promise<Response> {
  return fetch("https://prices.example/quote", {
    headers: { authorization: await exchange(req.headers.get("authorization") ?? "") },
  });
}
