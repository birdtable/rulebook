import { PutCommand } from "@aws-sdk/lib-dynamodb";
import type { Order } from "./types.js";

export async function createOrder(order: Order) {
  await db.send(new PutCommand({ TableName, Item: order }));
}
