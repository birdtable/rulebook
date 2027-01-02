export const open = async () => (await import("@aws-sdk/client-dynamodb")).DynamoDBClient;
