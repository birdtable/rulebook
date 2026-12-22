import { DeleteCommand as Remove } from "@aws-sdk/lib-dynamodb";

export const drop = (id: string) => new Remove({ TableName: "orders", Key: { id } });
