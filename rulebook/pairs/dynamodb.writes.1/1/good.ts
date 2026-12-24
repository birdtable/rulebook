import { findOrder } from "../store/orders.js";

export const handler = (id: string) => findOrder(id);
