export const logging = { logFormat: "JSON" };
new aws.cloudwatch.LogGroup("Orders");
export const name = `orders-${$app.stage}`;
