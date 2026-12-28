export const orders = new aws.dynamodb.Table("orders", { hashKey: "id", deletionProtectionEnabled: true }, { parent });
