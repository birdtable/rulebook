import { EventBridgeClient } from "@aws-sdk/client-eventbridge";

export const bus = new EventBridgeClient({});
