export const orders = new sst.aws.Function("Orders", {
  handler: "src/orders.handler",
  environment: { API_TOKEN_ARN: "arn:aws:secretsmanager:region:account:secret:orders", TOKEN_URL: "https://example.com/token", DB_PASSWORD_PARAM: "/orders/db-password" },
});
