import { saveOrder } from "../store/orders.js";

export const place = (order: Order) => saveOrder(order);
