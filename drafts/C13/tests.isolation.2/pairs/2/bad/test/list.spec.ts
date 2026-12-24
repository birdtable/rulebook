import { DynamoDBClient } from "@aws-sdk/client-dynamodb";
import { beforeAll } from "vitest";

let db: DynamoDBClient;

beforeAll(() => {
  db = new DynamoDBClient({});
});
