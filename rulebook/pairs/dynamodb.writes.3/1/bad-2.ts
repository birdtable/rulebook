import { UpdateCommand } from "@aws-sdk/lib-dynamodb";

export const rename = (input: Input) => send(UpdateCommand, input);
