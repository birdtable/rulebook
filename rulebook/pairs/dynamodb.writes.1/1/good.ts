import { findOrder } from "../store/orders";

export const handler = (id: string) => findOrder(id);
