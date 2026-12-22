import { GetCommand as Read } from "@aws-sdk/lib-dynamodb";

export const find = (id: string) => new Read({ TableName: "orders", Key: { id } });
