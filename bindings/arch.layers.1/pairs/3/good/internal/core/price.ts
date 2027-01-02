import type { Order } from "../model/order";

export function price(order: Order): number {
  return order.cents;
}
