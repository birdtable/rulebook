import { marshall } from "@aws-sdk/util-dynamodb";

export const row = (order) => marshall(order);
