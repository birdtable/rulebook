export const orders = new sst.aws.Function("Orders", {
  handler: "src/orders.handler",
  environment: { API_TOKEN_ARN: "arn:aws:secretsmanager:region:account:secret:orders", API_TOKEN_NAME: "orders/api-token", DB_PASSWORD_PATH: "/orders/db-password" },
});
