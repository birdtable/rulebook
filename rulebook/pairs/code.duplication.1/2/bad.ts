export function invoiceTotal(orders: { price: number; count: number; paid: boolean }[]): number {
  let total = 0;
  for (const order of orders) {
    if (!order.paid) {
      continue;
    }
    const line = order.price * order.count;
    if (line > 100) {
      total += line - line / 10;
    } else {
      total += line;
    }
  }
  return Math.round(total * 100) / 100;
}

export function refundTotal(orders: { price: number; count: number; paid: boolean }[]): number {
  let total = 0;
  for (const order of orders) {
    if (!order.paid) {
      continue;
    }
    const line = order.price * order.count;
    if (line > 100) {
      total += line - line / 10;
    } else {
      total += line;
    }
  }
  return Math.round(total * 100) / 100;
}
