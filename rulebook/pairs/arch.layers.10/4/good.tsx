import { storedOrders } from "#testing/store.js";

export const Orders = () => <p>{storedOrders.length}</p>;
