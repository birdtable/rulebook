// Outside the named place: an overwrite here is meant, and is a warning only.
import { PutCommand } from "@aws-sdk/lib-dynamodb";

export const save = (item: object) =>
  new PutCommand({ TableName: "profiles", Item: item });
