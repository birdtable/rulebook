import { http, HttpResponse } from "msw";

import { server } from "./server.js";

server.use(http.get("/api/orders", () => HttpResponse.json([])));
