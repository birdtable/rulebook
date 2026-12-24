export const getStock = (request: Request) =>
  fetch(stockUrl, { headers: { Authorization: request.headers.get("Authorization") ?? "" } });
