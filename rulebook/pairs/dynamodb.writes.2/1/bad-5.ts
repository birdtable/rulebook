import { reserve } from "../../orders/actions/reserve-stock";

export const createOrder = (id: string) => reserve(id);
