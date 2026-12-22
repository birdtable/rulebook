export const getStock = async (request: Request) => {
  const token = await exchangeToken(request.headers.get("Authorization"), { audience: "stock" });
  return fetch(stockUrl, { headers: { Authorization: `Bearer ${token}` } });
};
