import { limit } from "../users/limit.js";

export const price = 2;
export const total = (count) => Math.min(count * price, limit);
