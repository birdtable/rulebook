import { createServer } from "node:http";

import { total } from "./total.js";

export const server = createServer((_request, response) => {
  response.writeHead(200, { "content-type": "application/json" });
  response.end(JSON.stringify({ total: total([2, 3]) }));
});
