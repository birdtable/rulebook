import { http, HttpResponse } from "msw";

import { server } from "./server";

server.use(http.get("/api/orders", () => HttpResponse.json([])));
