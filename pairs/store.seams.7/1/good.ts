import type { CustomerClient } from './customer-client.js';
import type { OrderTable } from './order-table.js';

// The order service reads its own table and asks the customer service for the rest.
export async function orderSummary(orders: OrderTable, customers: CustomerClient, id: string) {
  const order = await orders.get(id);
  const customer = await customers.byId(order.customerId);
  return { id: order.id, customerName: customer.name };
}
