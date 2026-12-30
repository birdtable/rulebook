import { setupServer } from "msw/node";
import { handlers } from "./generated/handlers";

setupServer(...handlers).listen();
