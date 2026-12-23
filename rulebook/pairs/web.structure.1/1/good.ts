import { client } from "./api/client";

export const loadOrders = () => client.orders();
