import { saveOrder } from "../store/orders.js";

export const place = (order) => saveOrder(order);
