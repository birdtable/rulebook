import { storedOrders } from "./store.js";

export const Orders = () => <p>{storedOrders.length}</p>;
