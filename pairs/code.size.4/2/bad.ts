export function createOrder(customer: string, item: string, count: number, note: string, express: boolean): string {
  return `${customer} ${item} ${count} ${note} ${express}`;
}
