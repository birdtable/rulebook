import { orders } from "../order-repository.js";

export const createOrder = async (order: Order) => {
  if (await orders.has(order.id)) return;
  await db.send(new PutCommand({ TableName, Item: order }));
};
