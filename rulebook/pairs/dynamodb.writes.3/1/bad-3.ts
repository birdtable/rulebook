import * as ddb from "@aws-sdk/lib-dynamodb";

export const save = (order: Order) => client.send(new ddb.PutCommand({ TableName: table, Item: order }));
