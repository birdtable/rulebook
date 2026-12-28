export function createOrder(order: { customer: string; item: string; count: number; note: string; express: boolean }): string {
  return `${order.customer} ${order.item} ${order.count} ${order.note} ${order.express}`;
}
