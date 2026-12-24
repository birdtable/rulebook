import { client } from "./api/client.js";

export const loadOrders = () => client.orders();
