import { storedOrders } from "./store";

export const Orders = () => <p>{storedOrders.length}</p>;
