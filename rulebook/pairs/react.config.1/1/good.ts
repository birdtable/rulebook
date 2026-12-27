import { env } from "./env";

export const base = env.apiUrl;
export const dev = import.meta.env.DEV;
