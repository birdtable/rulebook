import { reserveStock } from "./reserve-stock.js";

export async function createOrder(order: Order) {
  await reserveStock(order);
  await db.send(new PutCommand({ TableName, Item: order }));
}
