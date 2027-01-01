export const orders = new sst.aws.Function("Orders", {
  handler: "src/orders.handler",
  environment: { DB_PASSWORD: "/orders/db-password" },
});
