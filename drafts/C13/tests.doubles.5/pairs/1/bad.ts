import { http, HttpResponse } from "msw";

export const handlers = [http.get("/api/orders", () => HttpResponse.json([]))];
