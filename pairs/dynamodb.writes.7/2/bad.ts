export const drop = (Key: object) => new DeleteCommand({ TableName: "audit", Key });
