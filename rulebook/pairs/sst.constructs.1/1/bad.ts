new sst.aws.Function("Orders", { handler: "src/orders.handler" });
new aws.dynamodb.Table("Lines", { hashKey: "pk" });
