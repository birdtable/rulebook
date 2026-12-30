import { Pool } from "undici";

export const origin = new Pool("http://127.0.0.1:8080");
