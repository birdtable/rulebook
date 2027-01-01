export const forget = (Key: object) => new DeleteCommand({ TableName: "sign-ins", Key });
