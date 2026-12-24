export const orderPlaced = (order: Order) => ({ type: "order.placed", orderId: order.id, customerEmail: order.customerEmail });
