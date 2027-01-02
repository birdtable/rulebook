import { PutCommand } from "@aws-sdk/lib-dynamodb";

export const record = (item: object) =>
  new PutCommand({
    TableName: "sign-ins",
    Item: item,
    ConditionExpression: "attribute_not_exists(pk)",
  });
