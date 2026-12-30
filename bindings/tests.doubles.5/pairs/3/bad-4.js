import { http } from "msw";

http.get("/a", () => null);
