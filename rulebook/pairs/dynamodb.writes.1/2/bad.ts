import { marshall } from "@aws-sdk/util-dynamodb";

export const row = (order: Order) => marshall(order);
