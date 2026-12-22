export const pool = openPool("orders");
export const dynamo = new DynamoDBClient({});
export const full = new PoolExhaustedError();
