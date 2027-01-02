import { findPrice } from "../store/prices.js";

export const priceOf = (id: string) => findPrice(id);
