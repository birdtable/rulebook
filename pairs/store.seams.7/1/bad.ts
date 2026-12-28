import type { CustomerTable } from './customer-table.js';
import type { OrderTable } from './order-table.js';

// The order service reads the customer service's table behind its back.
export async function orderSummary(orders: OrderTable, customers: CustomerTable, id: string) {
  const order = await orders.get(id);
  const customer = await customers.get(order.customerId);
  return { id: order.id, customerName: customer.name };
}
