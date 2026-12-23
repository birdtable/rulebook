import { DynamoDBClient } from "@aws-sdk/client-dynamodb";
import { findOrder } from "../store/orders";

test("finds an order", async () => {
  await findOrder(new DynamoDBClient({ endpoint: process.env.DYNAMODB_ENDPOINT }), "1");
});
