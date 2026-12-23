new sst.aws.Function("orders", { handler: "src/orders.handler", role: roles.orders }, { parent });
