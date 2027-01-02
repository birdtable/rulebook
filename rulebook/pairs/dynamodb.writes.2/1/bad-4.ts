import { reserve } from "#actions/reserve-stock";

export const createOrder = (id: string) => reserve(id);
