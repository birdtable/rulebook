import { setupServer } from "msw/node";
import { handlers } from "../gen/handlers";

export const server = setupServer(...handlers);
cache.get("/api/orders");
