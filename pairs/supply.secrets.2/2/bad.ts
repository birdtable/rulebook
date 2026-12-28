export const orders = new sst.aws.Function("Orders", {
  handler: "src/orders.handler",
  environment: { API_TOKEN: "abc123" },
});
